import AVFoundation
import Foundation
import Speech

/// Streams microphone audio into on-device SpeechAnalyzer transcription until the user stops,
/// stays silent for `silence` seconds after speaking, or `maxDuration` elapses.
/// SpeechAnalyzer, unlike SFSpeechRecognizer, works with Siri and Dictation turned off.
@MainActor
final class Listener {
  private let transcriber: SpeechTranscriber
  private let analyzer: SpeechAnalyzer
  private let analyzerFormat: AVAudioFormat
  private let silence: TimeInterval
  private let onComplete: (String) -> Void

  private let engine = AVAudioEngine()
  private let input: AsyncStream<AnalyzerInput>
  private let inputBuilder: AsyncStream<AnalyzerInput>.Continuation
  private var timer: DispatchSourceTimer?

  private let startedAt = Date()
  private var lastSpeechAt: Date?
  private var lastLevelAt = Date.distantPast
  private var transcript = Transcript()
  private var stopping = false
  private var completed = false

  private let noSpeechTimeout: TimeInterval = 8
  private let maxDuration: TimeInterval = 90

  init(
    transcriber: SpeechTranscriber,
    analyzerFormat: AVAudioFormat,
    silence: TimeInterval,
    onComplete: @escaping (String) -> Void
  ) {
    self.transcriber = transcriber
    self.analyzer = SpeechAnalyzer(modules: [transcriber])
    self.analyzerFormat = analyzerFormat
    self.silence = silence
    self.onComplete = onComplete
    (input, inputBuilder) = AsyncStream.makeStream(of: AnalyzerInput.self)
  }

  func start() throws {
    let inputNode = engine.inputNode
    let micFormat = inputNode.outputFormat(forBus: 0)
    guard let converter = AVAudioConverter(from: micFormat, to: analyzerFormat) else {
      throw ListenerError.unsupportedFormat(micFormat)
    }
    let tap = Self.makeTap(
      converter: converter,
      format: analyzerFormat,
      input: inputBuilder,
      onLevel: { [weak self] level in Task { @MainActor in self?.emitLevel(level) } },
      onError: { [weak self] error in Task { @MainActor in self?.handle(error: error) } }
    )
    inputNode.installTap(onBus: 0, bufferSize: 1024, format: micFormat, block: tap)

    engine.prepare()
    try engine.start()

    Task { [weak self, transcriber] in
      do {
        for try await result in transcriber.results {
          self?.handle(result: result)
        }
        self?.complete()
      } catch {
        self?.handle(error: error)
      }
    }
    Task { [weak self, analyzer, input] in
      do {
        try await analyzer.start(inputSequence: input)
      } catch {
        self?.handle(error: error)
      }
    }

    let timer = DispatchSource.makeTimerSource(queue: .main)
    timer.schedule(deadline: .now() + 0.1, repeating: 0.1)
    timer.setEventHandler { [weak self] in self?.tick() }
    timer.resume()
    self.timer = timer

    Emitter.emit(Event(type: "ready"))
  }

  /// Stops capturing and lets the analyzer finish the audio it already has.
  /// The results stream ends once it does, which completes the recording.
  func stop() {
    guard !stopping else { return }
    stopCapture()
    Task { [weak self, analyzer] in
      do {
        try await analyzer.finalizeAndFinishThroughEndOfInput()
      } catch {
        self?.handle(error: error)
      }
    }
  }

  private func stopCapture() {
    stopping = true
    timer?.cancel()
    engine.stop()
    engine.inputNode.removeTap(onBus: 0)
    inputBuilder.finish()
  }

  func cancel() -> Never {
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

  private func handle(result: SpeechTranscriber.Result) {
    guard !completed, transcript.apply(String(result.text.characters), isFinal: result.isFinal) else { return }
    // A revoked guess puts the recording back in the no-speech window.
    lastSpeechAt = transcript.heardSpeech ? Date() : nil
    Emitter.emit(Event(type: "partial", text: transcript.text))
  }

  /// After the user has spoken, an analyzer error still leaves a usable transcript, so it is kept.
  private func handle(error: Error) {
    guard !completed else { return }
    if !stopping { stopCapture() }
    if transcript.heardSpeech {
      Emitter.emit(Event(type: "warning", code: "recognition-ended", message: String(describing: error)))
      complete()
    } else {
      Emitter.fail("recognition-failed", error.localizedDescription)
    }
  }

  private func complete() {
    guard !completed else { return }
    completed = true
    Emitter.emit(Event(type: "transcript", text: transcript.text))
    onComplete(transcript.text)
  }

  private func emitLevel(_ level: Double) {
    let now = Date()
    guard !stopping, now.timeIntervalSince(lastLevelAt) >= 0.06 else { return }
    lastLevelAt = now
    Emitter.emit(Event(type: "level", level: level))
  }

  /// Runs on the audio thread, so it captures only what it needs and hops to the main actor for the rest.
  private nonisolated static func makeTap(
    converter: AVAudioConverter,
    format: AVAudioFormat,
    input: AsyncStream<AnalyzerInput>.Continuation,
    onLevel: @escaping @Sendable (Double) -> Void,
    onError: @escaping @Sendable (Error) -> Void
  ) -> AVAudioNodeTapBlock {
    { buffer, _ in
      do {
        input.yield(AnalyzerInput(buffer: try convert(buffer, with: converter, to: format)))
      } catch {
        onError(error)
        return
      }
      onLevel(level(of: buffer))
    }
  }

  private nonisolated static func convert(
    _ buffer: AVAudioPCMBuffer,
    with converter: AVAudioConverter,
    to format: AVAudioFormat
  ) throws -> AVAudioPCMBuffer {
    let ratio = format.sampleRate / buffer.format.sampleRate
    let capacity = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up))
    guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else {
      throw ListenerError.unsupportedFormat(format)
    }
    var consumed = false
    var conversionError: NSError?
    let status = converter.convert(to: output, error: &conversionError) { _, inputStatus in
      if consumed {
        inputStatus.pointee = .noDataNow
        return nil
      }
      consumed = true
      inputStatus.pointee = .haveData
      return buffer
    }
    if status == .error { throw conversionError ?? ListenerError.conversionFailed }
    return output
  }

  /// Maps buffer RMS to 0...1 over a -50 dB...0 dB window.
  private nonisolated static func level(of buffer: AVAudioPCMBuffer) -> Double {
    guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return 0 }
    let count = Int(buffer.frameLength)
    var sum: Float = 0
    for i in 0..<count { sum += samples[i] * samples[i] }
    let rms = sqrt(sum / Float(count))
    let decibels = 20 * log10(max(rms, 1e-7))
    return Double(min(max((decibels + 50) / 50, 0), 1))
  }
}

enum ListenerError: LocalizedError {
  case unsupportedFormat(AVAudioFormat)
  case conversionFailed

  var errorDescription: String? {
    switch self {
    case .unsupportedFormat(let format): "Cannot convert microphone audio to \(format)"
    case .conversionFailed: "Could not convert microphone audio for speech recognition"
    }
  }
}
