#!/usr/bin/env bash
# Build every release library from one Linux machine and package it into dist/.
# Needs: rustup, python3, and cargo-zigbuild with zig
# (python3 -m pip install cargo-zigbuild ziglang), plus the targets below
# (rustup target add ...). Linux builds ask for glibc 2.17 or newer.
set -euo pipefail
cd "$(dirname "$0")/.."

TARGETS=(
  "x86_64-unknown-linux-gnu linux amd64 librouter_studio.so"
  "aarch64-unknown-linux-gnu linux arm64 librouter_studio.so"
  "x86_64-apple-darwin darwin amd64 librouter_studio.dylib"
  "aarch64-apple-darwin darwin arm64 librouter_studio.dylib"
  "x86_64-pc-windows-gnu windows amd64 router_studio.dll"
  "aarch64-pc-windows-gnullvm windows arm64 router_studio.dll"
)

# Keep the builder's folders out of the panic messages inside the libraries.
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$PWD=/build --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$(rustc --print sysroot)=/rust"

rm -rf dist
for entry in "${TARGETS[@]}"; do
  read -r target goos goarch lib <<<"$entry"
  zig_target=$target
  [[ $goos == linux ]] && zig_target=$target.2.17
  flags=$RUSTFLAGS
  # A Mach-O library records its own path; the default is the build folder.
  [[ $goos == darwin ]] && flags+=" -C link-arg=-Wl,-install_name,@rpath/router-studio.dylib"
  # The oldest macOS Rust supports on arm64; unset, zig would ask for a recent one.
  RUSTFLAGS=$flags MACOSX_DEPLOYMENT_TARGET=11.0 cargo zigbuild --locked --release --lib --target "$zig_target"
  python3 scripts/package.py zip --lib "target/$target/release/$lib" --goos "$goos" --goarch "$goarch" --out dist
done
python3 scripts/package.py checksums --out dist
