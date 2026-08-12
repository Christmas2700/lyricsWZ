# Header Status Indicator Design

## Scope

Unify the visual language inside the console header without changing the header layout or any status-producing behavior.

## Component

Create `src/v5/ui/components/StatusIndicator.jsx`. It accepts `label`, `status`, and `title`. `status` is one of `normal`, `warning`, or `error`; the component renders one shared container, one shared dot, and the label.

The console header uses this component for voice recognition, projection connection, and save status. Projection connection continues to derive from `projectionDisplayStatus.projectionConnected`. Voice labels and branching remain unchanged. Save text remains unchanged; a display-only classifier maps failure text to `error`, in-progress text to `warning`, and completed text to `normal`.

## Visual Rules

All three indicators share height, padding, radius, font size, background, border, and dot size. Normal, warning, and error use green, yellow, and red dots respectively.

The existing projection mode label remains independent because it describes function mode rather than health. Within `.header-status`, it receives the same height and font size, a quieter surface, and consistent spacing so it does not resemble a button.

## Duplication

Remove the header-only voice and projection indicator markup and CSS after their three uses move to `StatusIndicator`. The smaller voice indicator inside the voice-follow settings card remains contextual UI and is not changed, preventing unrelated layout drift.

## Verification

Add a source contract test that fails until the shared component and all three header uses exist and the legacy header connection markup is removed. Run the focused test, full test suite, build, and the Electron development command. Do not use browser preview evidence.
