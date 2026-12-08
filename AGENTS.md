# AGENTS.md — karusel

KWin 6 tiling script: a niri-style scrolling tape of columns for Plasma Wayland.
Read README.md for behavior; this file is the contract + the traps.

## Precedence

Existing code and the user's stated contract win over your assumptions.
Behavioral reference priority: niri's carousel first, karousel (upstream,
imported at `ba3dca1`) second, KWin semantics canonical. Omarchy was dropped
completely (0.2.0) — do not reintroduce its defaults, modes, or hotkeys.

## Behavioral contract (user-set, non-negotiable)

- selected = focused = centered: the focused column is centered on the screen,
  unclamped — a centered window shows the desktop around it. Applies to focus
  moves, spawn, resize-finish, and the auto-focus after a minimize.
- Columns keep the window's own width. A new column's fraction is derived
  frame→strip: (frameWidth + 2*gapsIn) / tilingArea.width. Never set the
  fraction from the placed frame alone (frame = strip − 2*gapsIn) — that
  shrinks the column 10px per spawn/re-tile/unminimize cycle.
- Window width cap: screen width − 8px, enforced in
  `Column.clampWidthFraction(fraction, grid)` — the single chokepoint; every
  width-setting path goes through it.
- Resize is free and sticky, both edges. `Column.onUserResizeWidth(currentFrameWidth)`
  is idempotent: it sets the fraction from the dragged frame width + 2*gapsIn.
  NEVER accumulate per-event deltas against a start anchor — real KWin delivers
  many small frameGeometryChanged events and the drag snaps back (bug 0.1.4–0.1.5).
- Left-edge drags pan the camera live (Tiled resize branch): the strip is
  start-anchored, so without the pan the dragged edge snaps back to the old
  strip start at finish. Right-edge drags need no pan (left edge is the anchor).
- Minimize frees the column (window floats while minimized) and marks the next
  activation hard (`world.setPendingFocusMode("hard")`) so KWin's auto-focused
  neighbor gets centered. Unminimize re-tiles at own width.
- After a resize drag finishes, the camera centers the resized column
  (Grid's userResizeFinishedDelayer → centerStrip).
- Two behaviors only: the tape, and plain KWin windows (floated = handed back
  to KWin untouched). No mode system, no dwindle, no cycling.
- No default hotkeys. All actions ship unassigned; assignment is native
  (System Settings → Shortcuts, search "Karusel"). Hyprland Meta combos
  collide with KDE defaults.
- Tiled windows keep decorations; no keepBelow; outer margins 8px top/bottom,
  16px left/right (implemented as Desktop margins 11/11 + per-window gapsIn 5
  inset — horizontal margin = spec − gapsIn).

## Camera

`Tape.cameraOffset()` is the single authority at arrange time: content that
fits the viewport is centered (negative offset); overflowing content keeps
the offset as set — focus/resize center it via `centerStrip`, scroll moves it
freely. `setOffset` must NOT clamp: centered content needs negative offsets.
`centerStrip` goes through `setOffset` so inhibit_scroll still freezes it.

## Environment traps (each one cost a session)

- **KWin's QML engine caches the script's JS per compositor process.** A D-Bus
  reload (unloadScript + loadDeclarativeScript + run on the RETURNED id — ids
  are reused, the tree's "newest ScriptN" is not the new script) runs STALE
  code. The only true reload is a session restart (log out/in). After any
  install, tell the user to restart before testing; never claim live behavior
  from a reload.
- **Never `systemctl --user restart plasma-kwin_wayland`** — it kills every
  Wayland client (the user's open windows die). It was done once; do not repeat.
- **KWin's journal hides console.log and print.** console.warn/info/error land
  in `journalctl --user -u plasma-kwin_wayland`. Live probe pattern: write a
  script using console.warn with a unique marker, loadScript it, run via the
  returned id, grep the journal. KWin here is 6.8.4; `resize` = isInteractiveResize
  (gravity-gated), and resize drags deliver many small frameGeometryChanged events.
- **kglobalaccel persists active shortcuts in TWO files**: `~/.config/kglobalshortcutsrc`
  and `~/.local/state/kglobalshortcutsstaterc`. Clearing stale hotkeys requires:
  unload the script → `systemctl --user stop plasma-kded6` → delete the
  `karusel-*` lines from both files → start kded6 → reload the script. Cleaning
  while kded6 runs gets overwritten by its shutdown save.
- **Test mocks**: `MockKwinClient.getActualFrameGeometry()` returns a LIVE
  reference — snapshot with `getFrameGeometryCopy()` before a mutation or the
  "before" value mutates with the drag. `MockQmlSize(a, b)` in resizeWindow is
  width/height delta. Tape-offset asserts need `Math.round` (fraction drift).
- **Generators are source roots too** (`src/generators/`) — grep them for
  callers/symbols before declaring anything orphaned.

## Verification gates (all required; never claim done without them)

```
make build       # eslint + full test suite + tsc bundle + config xml/ui
make qjs-check   # parses the bundle with real Qt6 QJSEngine in distrobox "dev"
                 # (QJSEngine rejects object spread; Node tests do not)
make install     # kpackagetool6 upgrade into ~/.local/share/kwin/scripts
```

Tests run via `./run-ts.sh ./src/tests "<pattern>"` — 14 flow/unit tests.
Mutation-check new behavior: invert the condition, the matching test must fail,
restore. After any scripted block edit, grep for the removed identifiers and
recompile immediately.

## State

v0.4.0 (commit 106a048) — all fixes installed; the user must restart the
session for them to run. Nothing else pending. If a new bug report arrives,
reproduce it against the CURRENT installed bundle first
(`sha256sum package/contents/code/main.js ~/.local/share/kwin/scripts/karusel/contents/code/main.js`)
and check `systemctl --user show plasma-kwin_wayland -p ActiveEnterTimestamp`
against the install mtime — a stale compositor process explains "bugs" that
are already fixed.
