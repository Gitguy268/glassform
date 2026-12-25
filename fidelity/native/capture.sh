#!/usr/bin/env bash
# Renders fidelity/scenes.json with SwiftUI's own glass and writes the captures
# and the Core Animation filter dump to fidelity/native-captures/.
# Needs macOS 26+ and the Command Line Tools; no permissions.
set -euo pipefail
cd "$(dirname "$0")/.."
STAGE="${GLASSFORM_STAGE:-$HOME/Library/Caches/glassform-fidelity}"
mkdir -p "$STAGE" backgrounds native-captures
swiftc -O -o "$STAGE/GlassformReference" native/Sources/main.swift
"$STAGE/GlassformReference" --backgrounds backgrounds
"$STAGE/GlassformReference" --capture --scenes scenes.json --backgrounds backgrounds --out native-captures
