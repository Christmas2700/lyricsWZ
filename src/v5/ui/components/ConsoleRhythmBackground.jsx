export function ConsoleRhythmBackground({ className, mode, speed }) {
  const rhythmClassName = [className, `rhythm-mode-${mode}`]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={rhythmClassName}
      style={{ "--rhythm-speed": speed }}
      data-rhythm-mode={mode}
      data-rhythm-speed={speed}
      aria-hidden="true"
    >
      <span className="rhythm-orb orb-a" />
      <span className="rhythm-orb orb-b" />
      <span className="rhythm-orb orb-c" />
      <span className="rhythm-orb orb-d" />
    </div>
  );
}
