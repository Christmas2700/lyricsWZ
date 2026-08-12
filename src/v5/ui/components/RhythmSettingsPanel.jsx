export function RhythmSettingsPanel({ settings, onChange }) {
  function updateSettings(patch) {
    onChange?.({
      ...settings,
      ...patch
    });
  }

  return (
    <section className="editor-card rhythm-settings-panel" aria-label="背景律动设置">
      <div className="rhythm-settings-header">
        <strong>背景律动</strong>
        <button
          type="button"
          className={`rhythm-toggle-button ${settings.enabled ? "is-active" : "secondary"}`}
          aria-pressed={settings.enabled}
          onClick={() => updateSettings({ enabled: !settings.enabled })}
        >
          {settings.enabled ? "开启" : "关闭"}
        </button>
      </div>

      <label className="rhythm-setting-row">
        <span>模式</span>
        <select
          aria-label="律动模式"
          value={settings.mode}
          disabled={!settings.enabled}
          onChange={(event) => updateSettings({ mode: event.target.value })}
        >
          <option value="flow">Flow</option>
          <option value="pulse">Pulse</option>
          <option value="wave">Wave</option>
          <option value="ambient">Ambient</option>
        </select>
      </label>

      <label className="rhythm-setting-row rhythm-speed-row">
        <span>速度</span>
        <input
          type="range"
          aria-label="律动速度"
          min="0.5"
          max="3"
          step="0.5"
          value={settings.speed}
          disabled={!settings.enabled}
          onChange={(event) => updateSettings({ speed: Number(event.target.value) })}
        />
        <output>{settings.speed.toFixed(1)}x</output>
      </label>
    </section>
  );
}
