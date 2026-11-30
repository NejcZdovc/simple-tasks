import AVFoundation
import Foundation
import Speech

/// Streams microphone audio into on-device speech recognition until the user stops,
/// stays silent for `silence` seconds after speaking, or `maxDuration` elapses.
/// All state is touched on the main queue.
final class Listener {
  private let recognizer: SFSpeechRecognizer
  private let silence: TimeInterval
  private let onComplete: (String) -> Void

  private let engine = AVAudioEngine()
  private let request = SFSpeechAudioBufferRecognitionRequest()
  private var recognitionTask: SFSpeechRecognitionTask?
  private var timer: DispatchSourceTimer?

  private let startedAt = Date()
  private var lastSpeechAt: Date?
  private var lastLevelAt = Date.distantPast
  private var transcript = ""
  private var stopping = false
  private var completed = false

  private let noSpeechTimeout: TimeInterval = 8
  private let maxDuration: TimeInterval = 90
  private let finalResultGrace: TimeInterval = 2

  init(recognizer: SFSpeechRecognizer, silence: TimeInterval, onComplete: @escaping (String) -> Void) {
    self.recognizer = recognizer
    self.silence = silence
    self.onComplete = onComplete
  }

  func start() throws {
    request.shouldReportPartialResults = true
    request.addsPunctuation = true
    request.taskHint = .dictation
    if recognizer.supportsOnDeviceRecognition {
      request.requiresOnDeviceRecognition = true
    }

    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
      guard let self else { return }
      self.request.append(buffer)
      let level = Self.level(of: buffer)
      DispatchQueue.main.async { self.emitLevel(level) }
    }

    engine.prepare()
    try engine.start()

    recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
      DispatchQueue.main.async { self?.handle(result: result, error: error) }
    }

    let timer = DispatchSource.makeTimerSource(queue: .main)
    timer.schedule(deadline: .now() + 0.1, repeating: 0.1)
    timer.setEventHandler { [weak self] in self?.tick() }
    timer.resume()
    self.timer = timer

    Emitter.emit(Event(type: "ready"))
  }

  /// Stops capturing and waits briefly for the recogniser's final result.
  func stop() {
    guard !stopping else { return }
    stopping = true
    timer?.cancel()
    engine.stop()
    engine.inputNode.removeTap(onBus: 0)
    request.endAudio()
    DispatchQueue.main.asyncAfter(deadline: .now() + finalResultGrace) { [weak self] in self?.complete() }
  }

  func cancel() -> Never {
    recognitionTask?.cancel()
    engine.stop()
    exit(0)
  }

  private func tick() {
    let now = Date()
    if let lastSpeechAt, now.timeIntervalSince(lastSpeechAt) >= silence {
      stop()
    } else if lastSpeechAt == nil, now.timeIntervalSince(startedAt) >= noSpeechTimeout {
      stop()
    } else if now.timeIntervalSince(startedAt) >= maxDuration {
      stop()
    }
  }

  private func handle(result: SFSpeechRecognitionResult?, error: Error?) {
    if let result {
      let text = result.bestTranscription.formattedString
      if text != transcript {
        transcript = text
        lastSpeechAt = Date()
        Emitter.emit(Event(type: "partial", text: text))
      }
      if result.isFinal {
        complete()
        return
      }
    }

    guard let error else { return }
    // Ending audio or hearing nothing makes the recogniser report an error; the transcript so far is the answer.
    if stopping || !transcript.isEmpty || Self.isNoSpeech(error) {
      stop()
      complete()
    } else {
      Emitter.fail("recognition-failed", error.localizedDescription)
    }
  }

  private func complete() {
    guard !completed else { return }
    completed = true
    recognitionTask?.cancel()
    let text = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
    Emitter.emit(Event(type: "transcript", text: text))
    onComplete(text)
  }

  private func emitLevel(_ level: Double) {
    let now = Date()
    guard !stopping, now.timeIntervalSince(lastLevelAt) >= 0.06 else { return }
    lastLevelAt = now
    Emitter.emit(Event(type: "level", level: level))
  }

  /// Maps buffer RMS to 0...1 over a -50 dB...0 dB window.
  private static func level(of buffer: AVAudioPCMBuffer) -> Double {
    guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return 0 }
    let count = Int(buffer.frameLength)
    var sum: Float = 0
    for i in 0..<count { sum += samples[i] * samples[i] }
    let rms = sqrt(sum / Float(count))
    let decibels = 20 * log10(max(rms, 1e-7))
    return Double(min(max((decibels + 50) / 50, 0), 1))
  }

  private static func isNoSpeech(_ error: Error) -> Bool {
    let ns = error as NSError
    return ns.domain == "kAFAssistantErrorDomain" && (ns.code == 1110 || ns.code == 203)
  }
}
