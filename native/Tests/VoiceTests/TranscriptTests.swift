import Testing

@testable import simple_tasks_voice

@Test func volatileResultsReplaceEachOther() {
  var transcript = Transcript()
  let first = transcript.apply("Call", isFinal: false)
  let second = transcript.apply("Call the dentist", isFinal: false)
  #expect(first && second)
  #expect(transcript.text == "Call the dentist")
}

@Test func finalSegmentsJoinWithTheirOwnSpacing() {
  var transcript = Transcript()
  _ = transcript.apply("Call the dentist.", isFinal: true)
  _ = transcript.apply(" Then email", isFinal: false)
  #expect(transcript.text == "Call the dentist. Then email")
  _ = transcript.apply(" Then email Sarah.", isFinal: true)
  #expect(transcript.text == "Call the dentist. Then email Sarah.")
}

@Test func repeatingTheVolatileTextAsFinalIsNoChange() {
  var transcript = Transcript()
  _ = transcript.apply("Buy milk.", isFinal: false)
  let changed = transcript.apply("Buy milk.", isFinal: true)
  #expect(!changed)
}

@Test func revokedGuessIsAChangeButNotSpeech() {
  var transcript = Transcript()
  _ = transcript.apply("Hmm", isFinal: false)
  #expect(transcript.heardSpeech)
  let changed = transcript.apply("", isFinal: false)
  #expect(changed)
  #expect(transcript.text == "")
  #expect(!transcript.heardSpeech)
}
