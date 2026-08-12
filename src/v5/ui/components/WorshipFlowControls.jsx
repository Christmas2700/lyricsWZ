import {
  WORSHIP_FLOW_EVENTS,
  WORSHIP_FLOW_STATES,
} from "../../voice/worshipFlowState.js";

const pendingDurationOptions = [10000, 15000, 20000, 30000];

const stateLabels = {
  [WORSHIP_FLOW_STATES.SONG]: "歌曲跟随",
  [WORSHIP_FLOW_STATES.SONG_END_PENDING]: "歌曲结束确认中",
  [WORSHIP_FLOW_STATES.SONG_END]: "歌曲已结束",
  [WORSHIP_FLOW_STATES.PRAYER]: "祷告 / 讲话",
  [WORSHIP_FLOW_STATES.TRANSITION]: "歌曲切换准备",
};

export function WorshipFlowControls({
  worshipFlowState,
  onManualStateChange,
}) {
  const flowState = worshipFlowState?.state || WORSHIP_FLOW_STATES.TRANSITION;
  const pendingDuration = pendingDurationOptions.includes(
    Number(worshipFlowState?.songEndPendingDuration),
  )
    ? Number(worshipFlowState.songEndPendingDuration)
    : 15000;

  function send(event) {
    onManualStateChange?.({
      at: Date.now(),
      ...event,
    });
  }

  return (
    <div className="worship-flow-controls">
      <div className="worship-flow-controls__header">
        <span>WorshipFlowState 当前状态</span>
        <strong className={`worship-flow-status is-${flowState.toLowerCase()}`}>
          {flowState}
          <small>{stateLabels[flowState] || flowState}</small>
        </strong>
      </div>

      <div className="worship-flow-controls__actions" role="group" aria-label="敬拜流程状态">
        <button
          type="button"
          className={flowState === WORSHIP_FLOW_STATES.SONG ? "active" : ""}
          onClick={() => send({
            type: WORSHIP_FLOW_EVENTS.START_SONG,
            songId: worshipFlowState?.songId,
            reason: "Operator started song follow",
          })}
        >
          歌曲
        </button>
        <button
          type="button"
          className={flowState === WORSHIP_FLOW_STATES.PRAYER ? "active" : ""}
          onClick={() => send({
            type: WORSHIP_FLOW_EVENTS.ENTER_PRAYER,
            reason: "Operator entered prayer",
          })}
        >
          祷告 / 讲话
        </button>
        <button
          type="button"
          className={flowState === WORSHIP_FLOW_STATES.TRANSITION ? "active" : ""}
          onClick={() => send({
            type: WORSHIP_FLOW_EVENTS.MANUAL_SET,
            state: WORSHIP_FLOW_STATES.TRANSITION,
            reason: "Operator entered transition",
          })}
        >
          切歌准备
        </button>
      </div>

      <label className="worship-flow-controls__duration">
        歌曲结束确认时间
        <select
          value={pendingDuration}
          onChange={(event) => send({
            type: WORSHIP_FLOW_EVENTS.SET_PENDING_DURATION,
            duration: Number(event.target.value),
            reason: "Operator changed song end pending duration",
          })}
        >
          {pendingDurationOptions.map((duration) => (
            <option key={duration} value={duration}>
              {duration / 1000} 秒
            </option>
          ))}
        </select>
      </label>

      {flowState === WORSHIP_FLOW_STATES.SONG_END_PENDING && (
        <p>等待同曲歌词继续；到期后只进入 SONG_END，不会自动切换歌曲。</p>
      )}
      {flowState === WORSHIP_FLOW_STATES.SONG_END && (
        <p>当前歌曲保持不变，等待人工选择下一流程。</p>
      )}
    </div>
  );
}
