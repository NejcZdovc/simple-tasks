#!/usr/bin/env bash
set -euo pipefail

# Builds the Swift speech/parsing helper for Apple silicon into build/native,
# where forge.config.ts picks it up as an extra resource. There is no Intel build:
# on-device SpeechTranscriber, which recording depends on, needs Apple silicon.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/build/native"
ARGS=(--package-path "$ROOT/native" -c release --arch arm64)

swift build "${ARGS[@]}"
mkdir -p "$OUT"
cp "$(swift build "${ARGS[@]}" --show-bin-path)/simple-tasks-voice" "$OUT/simple-tasks-voice"
echo "Built $OUT/simple-tasks-voice"
