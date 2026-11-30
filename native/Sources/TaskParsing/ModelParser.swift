import Foundation
import FoundationModels

@Generable
struct ModelTask {
  @Guide(description: "Short imperative phrase for the work itself, without the deadline, category or blockers")
  var title: String
  @Guide(description: "The speaker's exact words for when it is due, such as 'by Friday at 3pm', or an empty string")
  var deadlinePhrase: String
  @Guide(description: "That deadline as YYYY-MM-DD, or an empty string when no deadline was given")
  var deadlineDate: String
  @Guide(description: "Category name, or an empty string")
  var category: String
  @Guide(description: "Each thing the task is blocked by or waiting on, as a short noun phrase")
  var blockers: [String]
}

/// Extracts a task with Apple's on-device foundation model.
public enum ModelParser {
  public static var isAvailable: Bool {
    SystemLanguageModel.default.isAvailable
  }

  public static func makeSession(context: ParseContext) -> LanguageModelSession {
    LanguageModelSession(instructions: instructions(context: context))
  }

  public static func parse(_ text: String, session: LanguageModelSession, context: ParseContext) async throws
    -> TaskDraft
  {
    let response = try await session.respond(to: text, generating: ModelTask.self)
    return sanitize(response.content, transcript: text, context: context)
  }

  static func instructions(context: ParseContext) -> String {
    let calendar = context.calendar
    let today = calendar.startOfDay(for: context.now)
    let weekday = context.formatter("EEEE")
    let short = context.formatter("EEE yyyy-MM-dd")
    let upcoming = (1...14).compactMap { calendar.date(byAdding: .day, value: $0, to: today) }.map(short.string)
    let categories = context.categories.isEmpty ? "none yet" : context.categories.joined(separator: ", ")

    return """
      You turn a dictated to-do note into a structured task.
      Today is \(weekday.string(from: today)) \(context.isoDate(today)). The next 14 days are: \
      \(upcoming.joined(separator: ", ")).

      Fields:
      - title: what needs doing, as a short imperative phrase. Keep names and specifics. Leave out the deadline, \
      category and blockers.
      - deadlinePhrase: copy the speaker's words for when it is due, including any time of day. Empty string when \
      there is no deadline.
      - deadlineDate: that deadline as a date, using the day list above for weekday names. Empty string when there \
      is no deadline.
      - category: existing categories are \(categories). Fill this only when the speaker says the word "category" \
      or says one of those names. Never guess a category from the topic. Empty string otherwise.
      - blockers: everything the speaker says the task is blocked by, waiting on or depends on. Drop lead-in words \
      such as "blocked on" or "waiting for". Empty list when there are none.
      """
  }

  static func sanitize(_ raw: ModelTask, transcript: String, context: ParseContext) -> TaskDraft {
    // The model sometimes leaves deadline words in the title; extracting them again strips them.
    var title = raw.title
    _ = RuleParser.extractDeadline(from: &title, context: context)
    title = RuleParser.cleanTitle(title)
    if title.isEmpty { title = RuleParser.cleanTitle(transcript) }

    return TaskDraft(
      title: title,
      deadline: resolveDeadline(raw, transcript: transcript, context: context),
      category: context.canonicalCategory(raw.category),
      blockers: raw.blockers.map(stripBlockerLeadIn).filter { !$0.isEmpty }
    )
  }

  /// The model is unreliable at spotting and computing dates, so the deterministic resolver reads the
  /// transcript first. The model's own answer is used only for phrasings the resolver does not know.
  static func resolveDeadline(_ raw: ModelTask, transcript: String, context: ParseContext) -> Deadline? {
    var text = transcript
    if let resolved = RuleParser.extractDeadline(from: &text, context: context) { return resolved }

    var phrase = raw.deadlinePhrase
    if let resolved = RuleParser.extractDeadline(from: &phrase, context: context) { return resolved }

    let date = raw.deadlineDate.trimmingCharacters(in: .whitespaces)
    guard !raw.deadlinePhrase.trimmingCharacters(in: .whitespaces).isEmpty,
      context.formatter("yyyy-MM-dd").date(from: date) != nil
    else { return nil }
    return Deadline(date: date, time: nil)
  }

  private static let leadIn = try! NSRegularExpression(
    pattern: #"^(?:i'?m |it'?s |we'?re )?(?:blocked (?:by|on)|waiting (?:on|for)|depends on|blocker:?)\s+"#,
    options: [.caseInsensitive]
  )

  private static func stripBlockerLeadIn(_ blocker: String) -> String {
    let trimmed = blocker.trimmingCharacters(in: .whitespacesAndNewlines.union(.punctuationCharacters))
    return leadIn.stringByReplacingMatches(
      in: trimmed, range: NSRange(trimmed.startIndex..., in: trimmed), withTemplate: "")
  }
}
