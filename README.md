# Simple Tasks

A macOS menu bar app for capturing tasks by voice. Press a shortcut, say what needs doing, when it is due, which category it belongs to and what is blocking it. Simple Tasks turns that into a task and saves it.

Speech recognition and parsing run on your Mac. Tasks live in a local SQLite database.

![macOS](https://img.shields.io/badge/platform-macOS%2026-000000?logo=apple&logoColor=white)
![Electron](https://img.shields.io/badge/electron-40-47848F?logo=electron&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Swift](https://img.shields.io/badge/Swift-6-F05138?logo=swift&logoColor=white)

## Features

### Voice capture

- **Global shortcut**: ⌥⇧Space by default; pick your own in Settings. Press once to start, again to stop early.
- **Auto-stop**: recording ends after 2 seconds of silence. The timeout is configurable.
- **One sentence is enough**: _"Send the Q4 report to Ana by end of the week, category work, blocked on finance numbers and legal sign-off"_ becomes:
  - title "Send the Q4 report to Ana"
  - deadline Friday
  - category Work
  - two blockers
- **On-device understanding**: Apple Intelligence (the FoundationModels framework) pulls out the title, category and blockers. Deadlines are resolved deterministically with `NSDataDetector` plus rules for phrases like "end of the week" or "in two weeks". The on-device model is unreliable at date arithmetic, so it isn't used for that.
- **Works without Apple Intelligence**: if Apple Intelligence is off, a built-in rule parser handles "category X", "blocked by / waiting on …" and the same deadline phrases.
- **Saved instantly**: a small panel at the top of the screen shows the parsed task for 5 seconds, with **Undo** and **Edit**.

### Menu bar

- Your top 5 open tasks. Those with the soonest deadline come first, so overdue tasks sit at the top. Tasks without a deadline follow, oldest first.
- Tick a task to complete it.
- Click a task to open it in the app.

### App

- **Views**: All open, Today (includes overdue), Upcoming, No deadline, Blocked, Done, plus one per category.
- **Editing**: title, deadline (date with an optional time), category, notes and blockers. Blockers can be resolved or removed.
- **Original dictation**: the transcript is kept with each task captured by voice.
- **Keyboard**:

  | Shortcut | Action |
  | --- | --- |
  | ⌘N | New task |
  | ⌘F | Search |
  | ⌘↩ | Complete or reopen the selected task |
  | ↑ / ↓ | Move through the list |

## Requirements

- An Apple silicon Mac with macOS 26 or later.
- Apple Intelligence is optional. Without it, the rule parser is used.
- Siri and Dictation can stay off. The first recording in a new language downloads Apple's on-device speech model.

## Development

### Prerequisites

- Node.js 24+
- Xcode 26 (Swift 6.2, macOS 26 SDK)

### Setup

```bash
npm install
npm start
```

`npm start` builds the Swift helper into `build/native/` and then starts Electron Forge.

> **Permissions in dev mode.** macOS checks microphone access against the app that launched Electron, which is your terminal. Either grant the terminal microphone access, or test voice capture with `npm run package` and open `out/Simple Tasks-darwin-arm64/Simple Tasks.app`, which asks for it on its own.

### Scripts

| Script | Description |
| --- | --- |
| `npm start` | Build the helper and run the app in development |
| `npm run package` | Package the app into `out/` |
| `npm run make` | Build the DMG and ZIP |
| `npm test` | Jest tests (store, deadlines, shortcuts, helper protocol) |
| `npm run test:native` | Swift tests for the rule parser |
| `npm run lint` / `lint:fix` / `format` | Biome |
| `npm run typecheck` | `tsc` for the main, renderer and test projects |
| `npm run full-check` | Everything above |
| `swift scripts/generate-icons.swift assets` | Regenerate the app and tray icons |

## Publishing a release

1. Open **Actions → Publish** on GitHub and run the workflow with `patch`, `minor` or `major`.
2. The workflow runs `full-check`, bumps the version, tags it, builds and signs the Apple silicon (arm64) app, and publishes the release.
3. It then uploads `latest-mac.yml` for auto-updates.

The workflow needs these secrets: `CSC_LINK`, `CSC_KEY_PASSWORD` and `APPLE_PASSWORD`. It also needs these variables: `APPLE_ID` and `APPLE_TEAM_ID`. They are the same as for Monitor.

## Auto updates

`electron-updater` checks GitHub releases at startup and every 24 hours. When an update has downloaded, it installs on the next quit. To install it right away, use **Restart to update** in the menu bar popup, **Restart** in the app's toast, or **Upgrade to x.y.z** in the app menu.

## Architecture

```
native/                            Swift package: speech + parsing helper
  Sources/simple-tasks-voice/      CLI: listen | parse | status, JSON lines on stdout
  Sources/TaskParsing/             RuleParser (NSDataDetector + rules), ModelParser (FoundationModels)
  Tests/TaskParsingTests/          Rule parser tests
src/
  shared/                          Types and pure helpers used by main and renderer
    deadline.ts                    Deadline <-> epoch ms, human labels
    accelerator.ts                 Key press -> Electron accelerator, ⌥⇧ formatting
  main/
    main.ts                        Bootstrap, menu, single-instance lock
    capture.ts                     Shortcut -> record -> parse -> save flow, drives the HUD
    shortcut.ts                    Global shortcut registration
    ipc-handlers.ts                IPC for the main window, tray popup and HUD
    data/                          node:sqlite database, migrations, task + settings stores
    voice/                         Helper process wrapper and JSON-lines protocol
    windows/                       Main window, tray popup, HUD
  renderer/
    main_window/, tray_popup/, hud/  HTML entries
    js/                            Vanilla TS UI (app.ts, tray-popup.ts, hud.ts, main/*)
    *-preload.ts                   Typed IPC bridges per window
test/                              Jest tests
```

## Key design decisions

- **A Swift helper instead of a native Node module.** Speech and FoundationModels are Swift-only APIs. A small CLI that speaks JSON lines keeps Electron free of native modules and can be run and tested on its own (`build/native/simple-tasks-voice parse "…"`).
- **`node:sqlite` instead of better-sqlite3.** Electron 40 ships it, so there is no native rebuild, and Jest runs the store against a real in-memory database.
- **Deadlines are stored as epoch ms plus a "has time" flag.** Date-only deadlines point at the end of that day. Sorting and overdue checks are then plain comparisons.
- **The model doesn't compute dates.** It is good at titles, categories and blockers. Spotting deadline phrases and doing the date arithmetic stays in deterministic code.

## Privacy

Audio is transcribed with on-device speech recognition only. Parsing uses Apple's on-device model or local rules. Nothing leaves your Mac.

## License

MIT
