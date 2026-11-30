import Foundation
import Testing

@testable import TaskParsing

/// Wednesday 2026-11-25 10:00 in a fixed zone so weekday maths is stable.
private let context: ParseContext = {
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = TimeZone(identifier: "Europe/Ljubljana")!
  let now = calendar.date(from: DateComponents(year: 2026, month: 11, day: 25, hour: 10))!
  return ParseContext(now: now, calendar: calendar, categories: ["Work", "Home"])
}()

@Test func extractsEverythingFromOneSentence() {
  let draft = RuleParser.parse(
    "Send the Q4 report to Ana by Friday, category work, blocked on finance numbers and legal sign-off",
    context: context
  )
  #expect(draft.title == "Send the Q4 report to Ana")
  #expect(draft.deadline == Deadline(date: "2026-11-27", time: nil))
  #expect(draft.category == "Work")
  #expect(draft.blockers == ["finance numbers", "legal sign-off"])
}

@Test func keepsSpokenTime() {
  let draft = RuleParser.parse("Call the dentist tomorrow at 5pm", context: context)
  #expect(draft.title == "Call the dentist")
  #expect(draft.deadline == Deadline(date: "2026-11-26", time: "17:00"))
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
  let draft = RuleParser.parse("Pay the electricity bill before the 3rd of December", context: context)
  #expect(draft.title == "Pay the electricity bill")
  #expect(draft.deadline == Deadline(date: "2026-12-03", time: nil))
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
