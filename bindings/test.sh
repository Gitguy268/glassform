#!/bin/sh
# Tests the bindings against the pictures of the Rust engine:
#   bindings/test.sh [c go python ruby php dotnet java zig]
# Without names it tests every language that is installed.
set -eu
cd "$(dirname "$0")/.."
root=$(pwd -W 2> /dev/null || pwd) # -W: Windows paths in Git Bash
cargo build --locked --release -p glassform-ffi
cargo run --locked --release --example scenes -- fidelity/scenes.json fidelity/backgrounds target/cases --raw
export GLASSFORM_CASES="$root/target/cases"
case "$(uname)" in
  Darwin) export GLASSFORM_LIBRARY="$root/target/release/libglassform_ffi.dylib" ;;
  MINGW* | MSYS*) export GLASSFORM_LIBRARY="$root/target/release/glassform_ffi.dll" ;;
  *) export GLASSFORM_LIBRARY="$root/target/release/libglassform_ffi.so" ;;
esac

run() (
  cd "$root/bindings"
  case $1 in
    c)
      cmake -S c -B "$root/target/cmake" -DCMAKE_BUILD_TYPE=Release &&
        cmake --build "$root/target/cmake" --config Release &&
        ctest --test-dir "$root/target/cmake" --build-config Release --output-on-failure
      ;;
    go) cd go && go vet . && go test -count=1 . ;;
    python) cd python && uv run --no-project --isolated --python '>=3.10' --with . --with pytest --with pillow --with numpy pytest -q tests ;;
    ruby) ruby ruby/test/test_glassform.rb ;;
    php) php php/test.php ;;
    dotnet) cd dotnet/test && dotnet run -c Release ;;
    java) cd java && gradle -q check ;;
    zig) cd zig && zig build test -Dglassform-library="$root/target/release" ;;
    *) echo "unknown language $1" >&2; exit 2 ;;
  esac
)

if [ $# -eq 0 ]; then
  for name in c:cmake go:go python:uv ruby:ruby php:php dotnet:dotnet java:gradle zig:zig; do
    if command -v "${name#*:}" > /dev/null; then set -- "$@" "${name%:*}"; else echo "skipped ${name%:*}: ${name#*:} is not installed"; fi
  done
fi
failed=
for language in "$@"; do
  echo "== $language"
  run "$language" || failed="$failed $language"
done
if [ -n "$failed" ]; then
  echo "failed:$failed" >&2
  exit 1
fi
echo "passed: $*"
