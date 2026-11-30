import Foundation
import Testing

@testable import TaskParsing

/// Wednesday 2026-11-25 10:00 in a fixed zone, for phrases the rule parser resolves itself.
private let context: ParseContext = {
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = TimeZone(identifier: "Europe/Ljubljana")!
  let now = calendar.date(from: DateComponents(year: 2026, month: 11, day: 25, hour: 10))!
  return ParseContext(now: now, calendar: calendar, categories: ["Work", "Home"])
}()

/// NSDataDetector resolves dates against the system clock and time zone, so phrases it handles
/// ("tomorrow", "the 3rd of December") are tested against the real current date.
private let liveContext = ParseContext(categories: ["Work", "Home"])

private func liveDate(daysFromToday days: Int) -> Date {
  let today = liveContext.calendar.startOfDay(for: liveContext.now)
  return liveContext.calendar.date(byAdding: .day, value: days, to: today)!
}

@Test func extractsEverythingFromOneSentence() {
  let draft = RuleParser.parse(
    "Send the Q4 report to Ana by tomorrow, category work, blocked on finance numbers and legal sign-off",
    context: liveContext
  )
  #expect(draft.title == "Send the Q4 report to Ana")
  #expect(draft.deadline == Deadline(date: liveContext.isoDate(liveDate(daysFromToday: 1)), time: nil))
  #expect(draft.category == "Work")
  #expect(draft.blockers == ["finance numbers", "legal sign-off"])
}

@Test func keepsSpokenTime() {
  let draft = RuleParser.parse("Call the dentist tomorrow at 5pm", context: liveContext)
  #expect(draft.title == "Call the dentist")
  #expect(draft.deadline == Deadline(date: liveContext.isoDate(liveDate(daysFromToday: 1)), time: "17:00"))
}

@Test func plainTaskHasNoExtras() {
  let draft = RuleParser.parse("remind me to water the plants", context: context)
  #expect(draft.title == "Water the plants")
  #expect(draft.deadline == nil)
  #expect(draft.category == nil)
  #expect(draft.blockers.isEmpty)
}

@Test func resolvesEndOfWeekToFriday() {
  let draft = RuleParser.parse("Ship the release due end of the week", context: context)
  #expect(draft.title == "Ship the release")
  #expect(draft.deadline == Deadline(date: "2026-11-27", time: nil))
}

@Test func resolvesEndOfMonth() {
  let draft = RuleParser.parse("File expenses by end of month", context: context)
  #expect(draft.deadline == Deadline(date: "2026-11-30", time: nil))
}

@Test func resolvesInNDays() {
  let draft = RuleParser.parse("Renew passport in two weeks", context: context)
  #expect(draft.title == "Renew passport")
  #expect(draft.deadline == Deadline(date: "2026-12-09", time: nil))
}

@Test func beforeADateMeansThatDate() {
  let target = liveDate(daysFromToday: 10)
  let english = Locale(identifier: "en_US_POSIX")
  let ordinal = NumberFormatter()
  ordinal.locale = english
  ordinal.numberStyle = .ordinal
  let day = ordinal.string(from: NSNumber(value: liveContext.calendar.component(.day, from: target)))!
  let month = target.formatted(Date.FormatStyle(locale: english, timeZone: liveContext.calendar.timeZone).month(.wide))

  let draft = RuleParser.parse("Pay the electricity bill before the \(day) of \(month)", context: liveContext)
  #expect(draft.title == "Pay the electricity bill")
  #expect(draft.deadline == Deadline(date: liveContext.isoDate(target), time: nil))
}

@Test func weekendAndNextWeek() {
  let weekend = RuleParser.parse("Clean up the garage this weekend", context: context)
  #expect(weekend.title == "Clean up the garage")
  #expect(weekend.deadline == Deadline(date: "2026-11-29", time: nil))

  let nextWeek = RuleParser.parse("Plan the offsite next week", context: context)
  #expect(nextWeek.deadline == Deadline(date: "2026-12-04", time: nil))
}

@Test func suffixCategoryAndNewCategoryName() {
  let draft = RuleParser.parse("Fix the bike, garage category", context: context)
  #expect(draft.title == "Fix the bike")
  #expect(draft.category == "Garage")
}

@Test func waitingOnIsABlocker() {
  let draft = RuleParser.parse("Book flights, waiting on visa approval", context: context)
  #expect(draft.title == "Book flights")
  #expect(draft.blockers == ["visa approval"])
}
