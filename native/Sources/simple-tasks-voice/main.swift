import AVFoundation
import Foundation
import FoundationModels
import Speech
import TaskParsing

let usage = """
  usage:
    simple-tasks-voice listen [--locale <id>] [--silence <seconds>] [--categories <json array>]
    simple-tasks-voice parse [--categories <json array>] [--rules] <text>
    simple-tasks-voice status

  listen  records from the microphone, then parses the transcript. Write "stop" or "cancel" to stdin to end early.
  parse   parses text without recording. --rules skips the on-device model.
  """

struct Options {
  var command = ""
  var locale = Locale.current
  var silence: TimeInterval = 2
  var categories: [String] = []
  var rulesOnly = false
  var text = ""

  init(_ arguments: [String]) {
    var rest = arguments[...]
    command = rest.popFirst() ?? ""
    var words: [String] = []
    while let argument = rest.popFirst() {
      switch argument {
      case "--locale": locale = Locale(identifier: Self.value(for: argument, from: &rest))
      case "--silence":
        let raw = Self.value(for: argument, from: &rest)
        guard let seconds = TimeInterval(raw), seconds > 0 else { Emitter.fail("bad-arguments", "invalid --silence \(raw)") }
        silence = seconds
      case "--categories":
        let raw = Self.value(for: argument, from: &rest)
        guard let list = try? JSONDecoder().decode([String].self, from: Data(raw.utf8)) else {
          Emitter.fail("bad-arguments", "--categories must be a JSON array of strings")
        }
        categories = list
      case "--rules": rulesOnly = true
      default: words.append(argument)
      }
    }
    text = words.joined(separator: " ")
  }

  private static func value(for flag: String, from rest: inout ArraySlice<String>) -> String {
    guard let value = rest.popFirst() else { Emitter.fail("bad-arguments", "\(flag) needs a value") }
    return value
  }
}

func parseTask(_ text: String, context: ParseContext, session: LanguageModelSession?) async {
  if let session {
    do {
      let task = try await ModelParser.parse(text, session: session, context: context)
      Emitter.emit(Event(type: "parsed", task: task, source: "model"))
      return
    } catch {
      Emitter.emit(Event(type: "warning", code: "model-failed", message: String(describing: error)))
    }
  }
  Emitter.emit(Event(type: "parsed", task: RuleParser.parse(text, context: context), source: "rules"))
}

func requestSpeechAccess() async -> SFSpeechRecognizerAuthorizationStatus {
  await withCheckedContinuation { continuation in
    SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
  }
}

func ensurePermissions() async {
  switch AVCaptureDevice.authorizationStatus(for: .audio) {
  case .authorized: break
  case .notDetermined:
    if await !AVCaptureDevice.requestAccess(for: .audio) {
      Emitter.fail("mic-denied", "Microphone access was denied")
    }
  default: Emitter.fail("mic-denied", "Microphone access is off in System Settings")
  }

  switch SFSpeechRecognizer.authorizationStatus() {
  case .authorized: break
  case .notDetermined:
    if await requestSpeechAccess() != .authorized {
      Emitter.fail("speech-denied", "Speech recognition access was denied")
    }
  default: Emitter.fail("speech-denied", "Speech recognition is off in System Settings")
  }
}

/// Reads "stop" / "cancel" commands from the parent. EOF means the parent went away.
/// Started before permissions are requested, so a parent that cancels or quits during the
/// permission prompt still ends this process. Before recording starts there is nothing to keep.
func watchStdin() {
  Thread.detachNewThread {
    while let line = readLine() {
      let command = line.trimmingCharacters(in: .whitespaces)
      DispatchQueue.main.async {
        guard let listener = activeListener else { exit(0) }
        if command == "stop" { listener.stop() }
        if command == "cancel" { listener.cancel() }
      }
    }
    DispatchQueue.main.async {
      activeListener?.cancel()
      exit(0)
    }
  }
}

/// Only touched on the main queue.
var activeListener: Listener?

func listen(_ options: Options) async {
  watchStdin()
  await ensurePermissions()

  guard let recognizer = SFSpeechRecognizer(locale: options.locale), recognizer.isAvailable else {
    Emitter.fail("speech-unavailable", "Speech recognition is not available for \(options.locale.identifier)")
  }

  let context = ParseContext(categories: options.categories)
  let session = ModelParser.isAvailable ? ModelParser.makeSession(context: context) : nil
  session?.prewarm()

  await MainActor.run {
    let listener = Listener(recognizer: recognizer, silence: options.silence) { transcript in
      guard !transcript.isEmpty else { exit(0) }
      Task {
        await parseTask(transcript, context: context, session: session)
        exit(0)
      }
    }
    do {
      try listener.start()
    } catch {
      Emitter.fail("audio-failed", "Could not start the microphone: \(error.localizedDescription)")
    }
    activeListener = listener
  }
}

let options = Options(Array(CommandLine.arguments.dropFirst()))

switch options.command {
case "listen":
  Task { await listen(options) }
  dispatchMain()
case "status":
  let locales = SFSpeechRecognizer.supportedLocales()
    .filter { SFSpeechRecognizer(locale: $0)?.supportsOnDeviceRecognition == true }
    .map { $0.identifier(.bcp47) }
    .sorted()
  let fallback = SFSpeechRecognizer()?.locale.identifier(.bcp47) ?? "en-US"
  Emitter.emit(
    Event(type: "status", modelAvailable: ModelParser.isAvailable, locales: locales, defaultLocale: fallback))
  exit(0)
case "parse":
  guard !options.text.isEmpty else { Emitter.fail("bad-arguments", "parse needs text") }
  let context = ParseContext(categories: options.categories)
  let session = !options.rulesOnly && ModelParser.isAvailable ? ModelParser.makeSession(context: context) : nil
  Task {
    await parseTask(options.text, context: context, session: session)
    exit(0)
  }
  dispatchMain()
default:
  FileHandle.standardError.write(Data(usage.utf8))
  exit(2)
}
