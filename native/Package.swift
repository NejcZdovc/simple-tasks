// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "SimpleTasksVoice",
  platforms: [.macOS(.v26)],
  targets: [
    .target(name: "TaskParsing"),
    .executableTarget(name: "simple-tasks-voice", dependencies: ["TaskParsing"]),
    .testTarget(name: "TaskParsingTests", dependencies: ["TaskParsing"]),
  ],
  swiftLanguageModes: [.v5]
)
