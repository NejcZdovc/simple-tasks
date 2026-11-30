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
  /// nil means the system language, see `systemSpeechLocale`.
  var locale: Locale?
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

func ensureMicrophoneAccess() async {
  switch AVCaptureDevice.authorizationStatus(for: .audio) {
  case .authorized: break
  case .notDetermined:
    if await !AVCaptureDevice.requestAccess(for: .audio) {
      Emitter.fail("mic-denied", "Microphone access was denied")
    }
  default: Emitter.fail("mic-denied", "Microphone access is off in System Settings")
  }
}

/// The language used when the user picks "System": the system language when SpeechTranscriber supports it.
func systemSpeechLocale() async -> Locale {
  await SpeechTranscriber.supportedLocale(equivalentTo: .current) ?? Locale(identifier: "en-US")
}

/// Resolves the locale to an installed on-device transcriber, downloading its model the first time.
func prepareTranscriber(for requested: Locale) async -> (SpeechTranscriber, AVAudioFormat) {
  guard SpeechTranscriber.isAvailable else {
    Emitter.fail("speech-unavailable", "This Mac does not support on-device speech transcription")
  }
  guard let locale = await SpeechTranscriber.supportedLocale(equivalentTo: requested) else {
    Emitter.fail("speech-unavailable", "Speech recognition is not available for \(requested.identifier)")
  }
  let transcriber = SpeechTranscriber(
    locale: locale, transcriptionOptions: [], reportingOptions: [.volatileResults], attributeOptions: [])
  // An app may reserve only a few locales. When a download needs a slot and none is free, an earlier choice gives one up.
  if !(await SpeechTranscriber.installedLocales).contains(locale) {
    let reserved = await AssetInventory.reservedLocales
    if !reserved.contains(locale), reserved.count >= AssetInventory.maximumReservedLocales,
      let freed = reserved.first
    {
      await AssetInventory.release(reservedLocale: freed)
    }
  }
  do {
    if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
      try await request.downloadAndInstall()
    }
  } catch {
    Emitter.fail(
      "speech-unavailable", "Could not download the speech model for \(locale.identifier): \(error.localizedDescription)")
  }
  guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else {
    Emitter.fail("speech-unavailable", "Speech recognition has no audio format for \(locale.identifier)")
  }
  return (transcriber, format)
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
  await ensureMicrophoneAccess()
  let requested = if let locale = options.locale { locale } else { await systemSpeechLocale() }
  let (transcriber, format) = await prepareTranscriber(for: requested)

  let context = ParseContext(categories: options.categories)
  let session = ModelParser.isAvailable ? ModelParser.makeSession(context: context) : nil
  session?.prewarm()

  await MainActor.run {
    let listener = Listener(transcriber: transcriber, analyzerFormat: format, silence: options.silence) { transcript in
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
  Task {
    let locales = await SpeechTranscriber.supportedLocales.map { $0.identifier(.bcp47) }.sorted()
    Emitter.emit(
      Event(
        type: "status", modelAvailable: ModelParser.isAvailable, locales: locales,
        defaultLocale: await systemSpeechLocale().identifier(.bcp47)))
    exit(0)
  }
  dispatchMain()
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
