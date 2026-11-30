import Foundation
import TaskParsing

/// One JSON object per line on stdout. This is the protocol the Electron main process reads.
struct Event: Encodable {
  let type: String
  var text: String?
  var level: Double?
  var task: TaskDraft?
  var source: String?
  var code: String?
  var message: String?
  var modelAvailable: Bool?
  var locales: [String]?
  var defaultLocale: String?
}

enum Emitter {
  private static let encoder = JSONEncoder()

  static func emit(_ event: Event) {
    guard var data = try? encoder.encode(event) else {
      FileHandle.standardError.write(Data("failed to encode event \(event.type)\n".utf8))
      return
    }
    data.append(0x0A)
    FileHandle.standardOutput.write(data)
  }

  static func fail(_ code: String, _ message: String) -> Never {
    emit(Event(type: "error", code: code, message: message))
    exit(1)
  }
}
