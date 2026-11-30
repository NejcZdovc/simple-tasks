import Foundation

/// Joins SpeechTranscriber results. Final results accumulate; a volatile result is a guess for the audio
/// after the last final one and replaces the previous guess. Each result's text carries its own leading
/// space, so segments join as they are.
struct Transcript {
  private var finalized = ""
  private(set) var text = ""

  /// A revoked guess empties the text without the user having said anything.
  var heardSpeech: Bool { !text.isEmpty }

  /// Returns whether the visible text changed.
  mutating func apply(_ segment: String, isFinal: Bool) -> Bool {
    var volatile = ""
    if isFinal {
      finalized += segment
    } else {
      volatile = segment
    }
    let combined = (finalized + volatile).trimmingCharacters(in: .whitespacesAndNewlines)
    guard combined != text else { return false }
    text = combined
    return true
  }
}
