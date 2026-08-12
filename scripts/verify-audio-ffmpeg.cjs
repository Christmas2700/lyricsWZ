#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const target = process.argv[2] || `${process.platform}-${process.arch}`;
const targetFiles = {
  "darwin-arm64": path.join("resources", "ffmpeg", "darwin-arm64", "ffmpeg"),
  "win32-x64": path.join("resources", "ffmpeg", "win32-x64", "ffmpeg.exe")
};
const relativePath = targetFiles[target];
if (!relativePath) throw new Error(`不支持的 FFmpeg 发布目标：${target}`);
const binaryPath = path.resolve(relativePath);
if (!fs.existsSync(binaryPath)) throw new Error(`缺少离线音频转换模块：${relativePath}`);
const size = fs.statSync(binaryPath).size;
if (size <= 0 || size > 40 * 1024 * 1024) throw new Error(`FFmpeg 体积异常：${(size / 1024 / 1024).toFixed(1)} MB`);
if (`${process.platform}-${process.arch}` !== target) {
  console.log(`FFmpeg exists for ${target}: ${relativePath} (${(size / 1024 / 1024).toFixed(1)} MB); runtime capability checks must run on that target.`);
  process.exit(0);
}

function inspect(flag) {
  return execFileSync(binaryPath, ["-hide_banner", flag], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

const encoders = inspect("-encoders");
if (!/^ A\S*\s+libmp3lame\s/m.test(encoders)) throw new Error("FFmpeg 缺少 libmp3lame 编码器");
if (/^ V[FSXBD.]{5}\s+(?![=])\S+/m.test(encoders)) throw new Error("FFmpeg 包含不允许的视频编码器");

const demuxers = inspect("-demuxers");
for (const demuxer of ["aac", "flac", "mov", "mp3", "ogg", "wav"]) {
  if (!new RegExp(`^ D\\s+${demuxer}(?:,|\\s)`, "m").test(demuxers)) {
    throw new Error(`FFmpeg 缺少 ${demuxer} 解封装器`);
  }
}

console.log(`Audio-only FFmpeg verified: ${relativePath} (${(size / 1024 / 1024).toFixed(1)} MB)`);
