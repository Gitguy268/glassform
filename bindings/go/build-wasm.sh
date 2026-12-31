#!/bin/sh
# Rebuilds glassform.wasm. Needs rustup with the wasm32-unknown-unknown target.
set -e
cd "$(dirname "$0")/../.."
# rustup first: a cargo from elsewhere, such as Homebrew, has no WebAssembly target.
PATH="${CARGO_HOME:-$HOME/.cargo}/bin:$PATH"
# --remap-path-prefix keeps the paths of this computer out of the file.
RUSTFLAGS="-C target-feature=+simd128 -C strip=symbols --remap-path-prefix=$HOME=." \
  cargo rustc --locked --release -p glassform-ffi --crate-type cdylib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/glassform_ffi.wasm bindings/go/glassform.wasm
