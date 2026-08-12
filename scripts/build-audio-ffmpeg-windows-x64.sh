#!/usr/bin/env bash
set -euo pipefail

if [[ "${MSYSTEM_CARCH:-}" != "x86_64" ]]; then
  echo "Run this script in an MSYS2 UCRT64 or MINGW64 x64 shell." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="8.0.1"
BUILD_ROOT="${TEMP:-/tmp}/lyrics-audio-ffmpeg-$VERSION"
SOURCE_DIR="$BUILD_ROOT/ffmpeg-$VERSION"
OUTPUT_DIR="$ROOT/resources/ffmpeg/win32-x64"

command -v x86_64-w64-mingw32-gcc >/dev/null
pkg-config --exists libmp3lame || { echo "Install the MSYS2 mingw-w64-x86_64-lame package first." >&2; exit 1; }
mkdir -p "$BUILD_ROOT" "$OUTPUT_DIR"
if [[ ! -d "$SOURCE_DIR" ]]; then
  curl --fail --location "https://ffmpeg.org/releases/ffmpeg-$VERSION.tar.xz" --output "$BUILD_ROOT/ffmpeg.tar.xz"
  tar -xf "$BUILD_ROOT/ffmpeg.tar.xz" -C "$BUILD_ROOT"
fi

cd "$SOURCE_DIR"
make distclean >/dev/null 2>&1 || true
./configure \
  --prefix="$BUILD_ROOT/install" \
  --arch=x86_64 \
  --target-os=mingw32 \
  --cross-prefix=x86_64-w64-mingw32- \
  --disable-everything \
  --disable-network \
  --disable-autodetect \
  --disable-doc \
  --disable-debug \
  --disable-ffplay \
  --disable-ffprobe \
  --disable-avdevice \
  --disable-swscale \
  --enable-small \
  --enable-gpl \
  --enable-static \
  --disable-shared \
  --enable-libmp3lame \
  --enable-protocol=file \
  --enable-demuxer=aac,flac,mov,mp3,ogg,wav \
  --enable-decoder=aac,alac,flac,mp3,opus,vorbis,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_f32le,pcm_f32be,pcm_f64le,pcm_f64be,pcm_u8 \
  --enable-parser=aac,flac,mpegaudio,opus,vorbis \
  --enable-filter=aresample \
  --enable-encoder=libmp3lame \
  --enable-muxer=mp3
make -j"${NUMBER_OF_PROCESSORS:-4}" ffmpeg
cp ffmpeg.exe "$OUTPUT_DIR/ffmpeg.exe"
strip "$OUTPUT_DIR/ffmpeg.exe" || true
cd "$ROOT"
node scripts/verify-audio-ffmpeg.cjs win32-x64
