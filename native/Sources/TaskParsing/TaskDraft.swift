import Foundation

public struct Deadline: Codable, Equatable, Sendable {
  /// Local calendar date, `yyyy-MM-dd`.
  public var date: String
  /// Local wall-clock time, `HH:mm`, or nil when only a day was given.
  public var time: String?

  public init(date: String, time: String?) {
    self.date = date
    self.time = time
  }
}

public struct TaskDraft: Codable, Equatable, Sendable {
  public var title: String
  public var deadline: Deadline?
  public var category: String?
  public var blockers: [String]

  public init(title: String, deadline: Deadline?, category: String?, blockers: [String]) {
    self.title = title
    self.deadline = deadline
    self.category = category
    self.blockers = blockers
  }
}

public struct ParseContext: Sendable {
  public let now: Date
  public let calendar: Calendar
  public let categories: [String]

  public init(now: Date = Date(), calendar: Calendar = .current, categories: [String]) {
    self.now = now
    self.calendar = calendar
    self.categories = categories
  }

  func formatter(_ format: String) -> DateFormatter {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.calendar = calendar
    formatter.timeZone = calendar.timeZone
    formatter.dateFormat = format
    return formatter
  }

  func isoDate(_ date: Date) -> String {
    formatter("yyyy-MM-dd").string(from: date)
  }

  func clockTime(_ date: Date) -> String {
    formatter("HH:mm").string(from: date)
  }

  /// Returns the existing category matching `name` case-insensitively, or `name` itself.
  func canonicalCategory(_ name: String) -> String? {
    let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines.union(.punctuationCharacters))
    if trimmed.isEmpty { return nil }
    if let existing = categories.first(where: { $0.caseInsensitiveCompare(trimmed) == .orderedSame }) {
      return existing
    }
    return trimmed.prefix(1).uppercased() + trimmed.dropFirst()
  }
}
