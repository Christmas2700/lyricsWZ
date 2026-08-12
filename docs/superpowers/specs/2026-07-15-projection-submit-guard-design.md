# Projection Submit Guard Design

## Goal

Keep the existing Preview and Projection panes visible at all times, while making the Electron main process the final authority for every projection send and projector-window action.

## Architecture

The Electron main process will perform a fresh `screen.getAllDisplays()` and `screen.getPrimaryDisplay()` query for each submit. It will select the non-primary Electron `Display` object internally, place the projector window using that object's real `bounds`, wait until the window is loaded and visible, deliver the payload, and return a structured Promise result. No renderer-cached display status or renderer-supplied coordinates may authorize or position a projector window.

The preload bridge will expose one invoke-based submit API. The renderer will prepare a candidate program state without committing it, await the main-process result, and only apply the program snapshot and output status after `{ success: true }`. Failures preserve Preview and show the returned message.

## Display lifecycle

- While detecting, the Projection pane shows `正在检测投影屏幕`.
- With no external display, it shows `未连接投影屏幕` and `连接第二显示器后可发送投影内容`.
- With an external display and no successful send in the current connection session, it shows `投影屏幕已连接，等待发送内容`.
- Only after a successful submit does it render the committed Projection content and `正在输出`.
- On `display-removed`, the main process closes or hides the projector window, clears its last payload, and publishes disconnected status. The renderer clears its successful-output flag. Reconnection never replays old content.

## Result contract

Success:

```js
{ success: true }
```

No second display:

```js
{
  success: false,
  code: "NO_SECOND_DISPLAY",
  message: "未检测到第二显示器，请连接投影设备后重试。"
}
```

Window creation, loading, visibility, or content-delivery failures return `PROJECTOR_WINDOW_FAILED` with `投影窗口创建失败，请重试。`.

## Scope

Changes are limited to Electron projection IPC/window lifecycle, the preload bridge, renderer projection transaction handling, the existing output workspace empty state, and focused tests. Preview/Projection proportions and unrelated database, voice, music, pagination, and visual systems remain unchanged.
