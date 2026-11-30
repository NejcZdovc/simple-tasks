import Foundation

/// Deterministic parser used when Apple Intelligence is unavailable.
/// Recognises deadlines via NSDataDetector plus a few phrases it misses,
/// "category X" / "X category", and "blocked by / waiting on ..." clauses.
public enum RuleParser {
  public static func parse(_ text: String, context: ParseContext) -> TaskDraft {
    var remaining = collapseWhitespace(text)

    let deadline = extractDeadline(from: &remaining, context: context)
    let category = extractCategory(from: &remaining, context: context)
    let blockers = extractBlockers(from: &remaining)

    return TaskDraft(title: cleanTitle(remaining), deadline: deadline, category: category, blockers: blockers)
  }

  // MARK: Deadline

  private static let connector = #"(?:\b(?:due|deadline(?:\s+is)?|by|before|until|on|for)\s+)*"#
  private static let timeHint = try! NSRegularExpression(
    pattern: #"\d\s*(?:am|pm|a\.m\.|p\.m\.)|\d:\d|\bat \d{1,2}\b|\bnoon\b|\bmidnight\b|\btonight\b|\bmorning\b|\bafternoon\b|\bevening\b|o'?clock"#,
    options: [.caseInsensitive]
  )

  /// The relative phrases below resolve against `context.now`. NSDataDetector has no reference date
  /// and always resolves against the system clock and time zone, which is what `context` holds in the app.
  static func extractDeadline(from text: inout String, context: ParseContext) -> Deadline? {
    if let relative = extractRelativeDeadline(from: &text, context: context) {
      return relative
    }

    let detector = try! NSDataDetector(types: NSTextCheckingResult.CheckingType.date.rawValue)
    let range = NSRange(text.startIndex..., in: text)
    guard let match = detector.firstMatch(in: text, range: range), let start = match.date else { return nil }
    // "before the 3rd" is reported as a range starting now; the deadline is where it ends.
    let date = match.duration > 0 ? start.addingTimeInterval(match.duration) : start

    let matched = (text as NSString).substring(with: match.range)
    let hasTime = timeHint.firstMatch(in: matched, range: NSRange(matched.startIndex..., in: matched)) != nil
    removeWithConnector(match.range, from: &text)

    return Deadline(date: context.isoDate(date), time: hasTime ? context.clockTime(date) : nil)
  }

  private static let numberWords = [
    "a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
  ]

  /// Phrases NSDataDetector does not resolve: "end of (the) week/month", "(this) weekend", "next week",
  /// "in N days/weeks".
  private static func extractRelativeDeadline(from text: inout String, context: ParseContext) -> Deadline? {
    let calendar = context.calendar
    let today = calendar.startOfDay(for: context.now)
    let weekday = calendar.component(.weekday, from: today)
    let (sunday, friday) = (1, 6)
    let daysUntil = { (target: Int) in (target - weekday + 7) % 7 }
    let patterns: [(String, (NSTextCheckingResult, String) -> Date?)] = [
      (#"\bend of (?:the |this )?week\b"#, { _, _ in
        calendar.date(byAdding: .day, value: daysUntil(friday), to: today)
      }),
      (#"\b(?:this |the )?weekend\b"#, { _, _ in
        calendar.date(byAdding: .day, value: daysUntil(sunday), to: today)
      }),
      (#"\bnext week\b"#, { _, _ in
        calendar.date(byAdding: .day, value: daysUntil(friday) + 7, to: today)
      }),
      (#"\bend of (?:the |this )?month\b"#, { _, _ in
        guard let interval = calendar.dateInterval(of: .month, for: today) else { return nil }
        return calendar.date(byAdding: .day, value: -1, to: interval.end)
      }),
      (#"\bin (\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten) (day|week)s?\b"#, { match, source in
        let amountText = (source as NSString).substring(with: match.range(at: 1)).lowercased()
        let unit = (source as NSString).substring(with: match.range(at: 2)).lowercased()
        guard let amount = Int(amountText) ?? numberWords[amountText] else { return nil }
        return calendar.date(byAdding: .day, value: unit == "week" ? amount * 7 : amount, to: today)
      }),
    ]

    for (pattern, resolve) in patterns {
      let regex = try! NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
      guard let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
        let date = resolve(match, text)
      else { continue }
      removeWithConnector(match.range, from: &text)
      return Deadline(date: context.isoDate(date), time: nil)
    }
    return nil
  }

  /// Removes `range` along with any "by / due / on ..." words directly before it.
  private static func removeWithConnector(_ range: NSRange, from text: inout String) {
    let ns = text as NSString
    let before = ns.substring(to: range.location)
    let connectorRegex = try! NSRegularExpression(pattern: connector + #"$"#, options: [.caseInsensitive])
    let start =
      connectorRegex.firstMatch(in: before, range: NSRange(before.startIndex..., in: before))?.range.location
      ?? range.location
    text = ns.replacingCharacters(in: NSRange(location: start, length: NSMaxRange(range) - start), with: " ")
  }

  // MARK: Category

  private static let categoryPatterns = [
    #"\b(?:in |under )?(?:the )?(?:category|tag(?:ged)?(?: as)?)(?: is|:)?\s+([\p{L}\p{N}-]+)"#,
    #"\b(?:in |under )?(?:the )?([\p{L}\p{N}-]+) category\b"#,
  ].map { try! NSRegularExpression(pattern: $0, options: [.caseInsensitive]) }

  static func extractCategory(from text: inout String, context: ParseContext) -> String? {
    for regex in categoryPatterns {
      guard let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) else { continue }
      let name = (text as NSString).substring(with: match.range(at: 1))
      text = (text as NSString).replacingCharacters(in: match.range, with: " ")
      return context.canonicalCategory(name)
    }
    return nil
  }

  // MARK: Blockers

  private static let blockerRegex = try! NSRegularExpression(
    pattern:
      #"(?:\b(?:and |but )?(?:i'?m |it'?s |it is |this is |i am )?)(?:blocked (?:by|on)|waiting (?:on|for)|depends on|blockers?(?: is| are|:)?)\s+([^.;]+)"#,
    options: [.caseInsensitive]
  )
  private static let blockerSeparator = try! NSRegularExpression(
    pattern: #"\s*(?:,\s*(?:and\s+)?|\s+and\s+)"#,
    options: [.caseInsensitive]
  )

  static func extractBlockers(from text: inout String) -> [String] {
    guard let match = blockerRegex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) else {
      return []
    }
    let clause = (text as NSString).substring(with: match.range(at: 1))
    text = (text as NSString).replacingCharacters(in: match.range, with: " ")

    let marked = blockerSeparator.stringByReplacingMatches(
      in: clause,
      range: NSRange(clause.startIndex..., in: clause),
      withTemplate: "\u{1F}"
    )
    return marked.split(separator: "\u{1F}").map { trimPunctuation(String($0)) }.filter { !$0.isEmpty }
  }

  // MARK: Title

  private static let leadingFiller = try! NSRegularExpression(
    pattern:
      #"^(?:(?:ok(?:ay)?|so|um+|uh+|new task|task|to ?do|reminder)[\s,:]+)*(?:(?:i (?:need|have|want|got) to|i should|i must|remind me to|don'?t forget to|need to|have to|remember to)\s+)?"#,
    options: [.caseInsensitive]
  )
  private static let dangling = try! NSRegularExpression(
    pattern: #"(?:[\s,]+(?:and|but|also|so|which is|that is|it'?s|its))+$"#,
    options: [.caseInsensitive]
  )

  static func cleanTitle(_ text: String) -> String {
    var title = collapseWhitespace(text)
    title = leadingFiller.stringByReplacingMatches(
      in: title, range: NSRange(title.startIndex..., in: title), withTemplate: "")
    title = collapseWhitespace(title.replacingOccurrences(of: #"\s+([,.;:!?])"#, with: "$1", options: .regularExpression))
    title = trimPunctuation(title)
    title = dangling.stringByReplacingMatches(in: title, range: NSRange(title.startIndex..., in: title), withTemplate: "")
    title = trimPunctuation(title)
    return title.prefix(1).uppercased() + title.dropFirst()
  }

  private static func collapseWhitespace(_ text: String) -> String {
    text.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
      .trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private static func trimPunctuation(_ text: String) -> String {
    text.trimmingCharacters(in: .whitespacesAndNewlines.union(CharacterSet(charactersIn: ",.;:!?-")))
  }
}
