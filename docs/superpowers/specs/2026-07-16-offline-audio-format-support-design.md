# Offline Audio Format Support Design

## Goal

Support MP3, M4A, AAC, WAV, FLAC, and OGG in the offline Electron music library while keeping original uploads and using a generated MP3 copy for playback.

## Supported releases

- macOS Apple Silicon (`darwin-arm64`)
- Windows 10/11 x64 (`win32-x64`)
- No Intel macOS or Windows ARM64 binary is packaged.

## Import and cache flow

The renderer accepts only the six documented extensions and submits each file through the existing preload bridge. The Electron main process validates the extension, copies the original file into the local music directory, and computes a SHA-256 content hash. MP3 files use the preserved original as their playback asset. Every other supported format is converted offline to a deterministic cache name derived from the content hash.

If the deterministic MP3 cache already exists and is non-empty, import reuses it. Otherwise Electron invokes the platform-specific, audio-only FFmpeg executable with a fixed argument list and writes through a temporary file before atomically renaming the completed MP3. A failed conversion removes the temporary output and returns an explicit per-file error.

## Stored track data

Each normalized track stores:

- `originalPath`: preserved original local file path
- `originalExtension`: lowercase source extension including the leading dot
- `playbackPath`: original path for MP3 or generated cache path for other formats
- `source`: project-asset URL built from `playbackPath`
- existing stable identity and display fields such as `id`, `name`, `fileSize`, `modifiedAt`, and `addedAt`

Legacy tracks continue to load. Missing new fields are derived from the existing `filePath` and `source` fields where possible. The visible song name remains the original uploaded name and extension.

## Playback and playlist behavior

The host and projector `<audio>` elements continue using the existing player and state flow, but their source always resolves to `playbackPath`. Play, pause, loop-next, manual selection, ordering, and output-target behavior remain unchanged. Native media errors remain visible and include the track name and a useful reason.

## Deletion

Deleting a track calls a new Electron IPC operation before removing it from state. The operation may delete only files located inside the managed music directory. It removes the preserved original and, when distinct, its MP3 cache. A cleanup failure is shown to the user and leaves the playlist entry intact so that the database cannot silently point at partially deleted data.

## FFmpeg packaging

The app resolves only `resources/ffmpeg/darwin-arm64/ffmpeg` or `resources/ffmpeg/win32-x64/ffmpeg.exe`. Production builds must use binaries configured with video encoders, video decoders, video filters, and unrelated protocols disabled. Only local file access, the six input containers/codecs, PCM resampling, and MP3 encoding are enabled. No runtime download or network conversion is allowed.

The repository includes a capability verifier that rejects binaries exposing video encoders. Packaging fails when the binary for the requested release target is absent or does not satisfy the audio-only contract.

## Errors

Unsupported files display: `支持格式：MP3 / M4A / AAC / WAV / FLAC / OGG`. Import, conversion, missing binary, corrupt input, and playback failures are reported in the existing music status panel. Mixed batch imports preserve successful items and list each failed item.

## Verification

Automated tests cover format validation, deterministic cache reuse, conversion failure cleanup, metadata normalization, deletion boundaries, batch outcomes, ordering, removal, and next-track decisions. The build and full test suite run before Electron-only manual verification with MP3, M4A, WAV, and a mixed-format batch. Browser verification is forbidden.
