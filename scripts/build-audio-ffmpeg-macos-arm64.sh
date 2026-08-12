#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)-$(uname -m)" != "Darwin-arm64" ]]; then
  echo "This builder must run on Apple Silicon macOS." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="8.0.1"
BUILD_ROOT="${TMPDIR:-/tmp}/lyrics-audio-ffmpeg-$VERSION"
SOURCE_DIR="$BUILD_ROOT/ffmpeg-$VERSION"
OUTPUT_DIR="$ROOT/resources/ffmpeg/darwin-arm64"
LAME_PREFIX="$(brew --prefix lame)"
LAME_STATIC_DIR="$BUILD_ROOT/lame-static"

mkdir -p "$BUILD_ROOT" "$OUTPUT_DIR" "$LAME_STATIC_DIR"
cp "$LAME_PREFIX/lib/libmp3lame.a" "$LAME_STATIC_DIR/libmp3lame.a"
if [[ ! -d "$SOURCE_DIR" ]]; then
  curl --fail --location "https://ffmpeg.org/releases/ffmpeg-$VERSION.tar.xz" --output "$BUILD_ROOT/ffmpeg.tar.xz"
  tar -xf "$BUILD_ROOT/ffmpeg.tar.xz" -C "$BUILD_ROOT"
fi

cd "$SOURCE_DIR"
make distclean >/dev/null 2>&1 || true
PKG_CONFIG_PATH="$LAME_PREFIX/lib/pkgconfig" ./configure \
  --prefix="$BUILD_ROOT/install" \
  --arch=arm64 \
  --cc=clang \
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
  --extra-cflags="-I$LAME_PREFIX/include" \
  --extra-ldflags="-L$LAME_STATIC_DIR" \
  --enable-protocol=file \
  --enable-demuxer=aac,flac,mov,mp3,ogg,wav \
  --enable-decoder=aac,alac,flac,mp3,opus,vorbis,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_f32le,pcm_f32be,pcm_f64le,pcm_f64be,pcm_u8 \
  --enable-parser=aac,flac,mpegaudio,opus,vorbis \
  --enable-filter=aresample \
  --enable-encoder=libmp3lame \
  --enable-muxer=mp3
make -j"$(sysctl -n hw.logicalcpu)" ffmpeg
cp ffmpeg "$OUTPUT_DIR/ffmpeg"
chmod +x "$OUTPUT_DIR/ffmpeg"
strip -x "$OUTPUT_DIR/ffmpeg"
if otool -L "$OUTPUT_DIR/ffmpeg" | grep -q 'libmp3lame'; then
  echo "FFmpeg unexpectedly depends on a dynamic libmp3lame." >&2
  exit 1
fi
cd "$ROOT"
node scripts/verify-audio-ffmpeg.cjs darwin-arm64
