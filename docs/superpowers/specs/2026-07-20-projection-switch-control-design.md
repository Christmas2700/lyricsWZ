# Projection Switch Control Design

## Scope

Add an explicit projection-output switch to the existing Electron Projection Window architecture. Keep lyric following, voice recognition, preview rendering, projection rendering, and the operating system display mode unchanged.

## Runtime State

Electron owns two non-persisted runtime booleans:

- `projectionEnabled`: whether the projector BrowserWindow may be visible and accept output.
- `projectionContentActive`: whether user-selected content is active on the projector.

Both default to `false`. Opening sets `projectionEnabled = true` and keeps `projectionContentActive = false`. A successful user content submission sets content active. Clearing content returns to the existing default blank background and sets content inactive. Closing synchronously sets both values to false before any asynchronous work and hides the projector BrowserWindow so the extended display returns to the desktop.

## Opening and Standby

`projector:open` receives a standby payload produced with the existing blank/default-background projection builder. Electron detects a secondary display, creates or restores the existing projector BrowserWindow while it remains hidden, applies the standby payload, and only then calls `showInactive()`. It never sends the current Program or Preview state. Reopening after a close repeats this standby sequence and never restores the previous lyric, slide, notification, or media background.

When no external display exists, opening leaves both runtime booleans false and displays: `未检测到外接投影屏幕，请连接第二屏幕后重新打开投影。` Preview remains unaffected.

## Submission Priority

The existing projection submitter remains the only content-delivery path. It rejects submissions while projection is disabled. While projection is enabled but waiting, only a payload explicitly marked as a user activation may set `projectionContentActive = true`; voice-follow and background refresh traffic cannot activate content. Once content is active, existing automatic-follow and renderer update behavior continues unchanged.

Closing invalidates in-flight submissions, rejects pending acknowledgements, clears the cached last projector payload, and hides the window immediately. Delayed lyric, PPT, countdown, music, background, or animation requests cannot reopen it.

## UI and Safety

The top Dock renders one projection switch control using these labels:

- `🟢 投影开启`
- `⚪ 投影关闭`
- `🔴 投影异常`

When enabled without active content, an adjacent status reads `⚪ 等待内容发送`. Existing current-content status remains available once content becomes active.

`Settings -> Projection` stores `projectionCloseProtection` in the existing output settings object. `confirm` is the default and opens a native confirmation dialog with the specified copy. `immediate` invokes close without a dialog. No long-press mode is added.

## Verification

Use focused Node tests for state gates, source contracts, settings normalization, IPC exposure, and exact UI copy. Then run `npm test`, `npm run build`, and finally `npm run electron:dev`. Browser verification is not permitted.
