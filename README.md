# Karusel

KWin script replicating **Hyprland's scrolling layout** (the "carousel" tape)
with **Omarchy's shipped defaults** — no tweaks, no extra modes.

Two bases went in:

- Karousel v0.18 (Peter Fajdiga) — the KWin window-management core:
  per-desktop grids, virtual desktops/activities, transients, docks,
  window rules, docking, pinning, focus passing, the test harness.
- Hyprland `ScrollingAlgorithm.cpp` + `ScrollTapeController.cpp`
  (main, as of Dec 2026) — the tape semantics, ported function by
  function. Omarchy's defaults come from
  `omacom/omarchy` (quattro): `default/hypr/looknfeel.lua`
  (`scrolling.column_width = 0.49`, `general.gaps_in = 5`) and the
  Hyprland scrolling defaults (`focus_fit_method = fit`,
  `follow_focus = 1`, `follow_min_visible = 0.4`, `wrap_focus = true`,
  `wrap_swapcol = true`, `fullscreen_on_one_column = true`,
  `explicit_column_widths = "0.333, 0.5, 0.667, 1.0"`, `direction = right`).
  karusel deviations from Omarchy (user contract, 0.1.4+): columns take the
  window's own width instead of `column_width` (fallback only) and
  `fullscreen_on_one_column` defaults off.

## Behavior (the Hyprland contract)

- Windows live on a horizontal tape of columns; a column takes **the
  window's own width** (apps like terminals size themselves), clamped to
  [0.05, 1.0] of the usable width; `column_width` (0.49) is only the
  fallback. Horizontal size is never enforced: edge-drag resizing works
  and the size persists.
- A lone column keeps the window's width too (`fullscreen_on_one_column`
  defaults off — scrolling never maximizes a window horizontally).
- Only the vertical size is layout-owned: windows fill their column's
  height (full height for single-window columns).
- A new window opens in its **own column right after the focused one**
  and the tape fits it into view (`newTarget`).
- Focus moves (`Meta+A/D/W/S`) jump columns/windows; focus **wraps** at the
  tape ends. Keyboard focus moves always scroll the tape (hard input);
  mouse clicks scroll it only when the clicked column is not fully visible;
  other activations need `follow_min_visible` of the column on screen.
- The focused window in a column is remembered; jumping back to a column
  restores it (`lastFocusedTarget`).
- Minimized windows stay tiled: they keep their column and return to the
  same slot on unminimize, and the tape does not jump.
- The tape can be scrolled away from the focused window (three-finger
  touchpad swipe); focus does not follow.
- Closing the last column pulls the tape back by its width and clamps the
  offset (no dangling empty space past the last column).
- Column widths are fractions clamped to `[0.05, 1.0]`; `colresize`
  can set absolute widths, apply relative deltas, cycle the configure
  list, or resize all columns (`fit all`).
- Heights inside a column are fractions too: a new window takes
  `1/(n+1)`, the rest shrink by `n/(n+1)`; closing one renormalizes.
  Resizing a window's top/bottom edge trades height with its neighbor,
  floored at 0.1 of the usable height.
- `expel`/`consume`/`promote`/`consume_or_expel`/`swapcol` match the
  Hyprland layout messages exactly, including wrap and edge-window
  semantics.
- `fit active/expand/all/visible/toend/tobeg`, `center`, `fit_into_view`,
  `snap`, `inhibit_scroll` are all implemented as actions.

## Workspace layout modes (Omarchy's cycle)

Every workspace cycles **dwindle -> floating -> scrolling -> dwindle**
with `Meta+Shift+L` (backwards `Meta+Alt+Shift+L`), exactly Omarchy's
`omarchy-hyprland-workspace-layout-toggle` contract (Omarchy's plain
`Super+L` is KDE's Lock Session, so the default keys stay on the L
column with Shift). The mode is a
property of the workspace; windows move between layouts on switch and
back, and the mode remembers which windows it floated (only those are
re-tiled when the mode ends). Modes are per-session: a KWin script
cannot write state, so every workspace starts in scrolling on login.

### Dwindle

A faithful port of Hyprland's `DwindleAlgorithm` with Omarchy's dwindle
defaults (`preserve_split`, `force_split = 2`: the new window always
lands second in the split).

- New windows split the pane of the focused (or hovered) window; a wide
  pane splits side-by-side, a tall one top/bottom (`split_width_multiplier` 1)
- `default_split_ratio` 1.2: the pre-existing window keeps the bigger
  share; `Meta+Ctrl++`/`-` move the split boundary, clamped to
  [0.1, 1.9]; pushing a window's edge does the same
- `Meta+J` flips the focused split (`togglesplit`); `swapsplit` is
  available unbound
- closing a window collapses its pane onto the sibling
- focus arrows navigate geometrically; `Meta+Shift+arrows` swap the
  window with its neighbor
- gaps: 8px top/bottom, 16px left/right at the screen edges;
  `gaps_in` 5 between windows

### Floating

A port of Omarchy's `workspace-modes.lua`:

- leaving a mode floats each window where it was: fully visible,
  non-filling windows keep their spot (drawn in 10px, lowered by the
  30px titlebar); anything else gets `min(1100, 64%) x min(760, 68%)`
  centered and cascaded 36px per window (4 slots, down-right only, like
  Omarchy)
- new windows on a floating workspace float at once, centered-cascaded
- only the mode-floated windows are re-tiled when the mode ends; windows
  floated by the user or by rules stay floating

## Undecoration

By default karusel sets `noBorder = true` on **every tiled window** —
Qt, KDE, GTK (server-side decorations) and anything else. Floating
windows keep their decorations back so they stay draggable by their
titlebar, which is what Omarchy's hyprbars does for floated windows.
GTK apps that draw their own headerbars (CSD) keep those app-drawn
headers — KWin cannot strip client-side chrome; that matches how those
apps behave on Hyprland too (they'd render their own headerbars there).

## Differences from Hyprland (KWin substrate, not behavior)

- Virtual desktops: Hyprland workspaces are per-monitor; KDE desktops
  get their own tape. Windows on multiple desktops/activities are
  floated (karousel rule).
- No workspace rule for `direction` (vertical tapes): karusel is
  horizontal (Omarchy default) only.
- Touchpad: Hyprland scrolls the tape with two-finger horizontal scroll;
  KWin scripts cannot capture two-finger scrolls, so three-finger
  swipes scroll the tape (disable KDE's workspace-switching gesture).
- Animations run at KWin's speed; Hyprland's exact easing/`popin` are
  compositor-specific and not replicated.
- Keybindings keep karousel's KWin-safe letters (Meta+A/S free; Meta+D
  and Meta+W are KDE's Show Desktop/Overview, so focus right/up sit on
  Meta+Ctrl+D/Meta+Ctrl+W); the *behavior* each binding triggers is the
  Hyprland one.

## Key bindings

| Shortcut | Action |
| --- | --- |
| Meta+Space | Toggle floating |
| Meta+A / Meta+Ctrl+D | Focus left/right (wraps) |
| Meta+Ctrl+W / Meta+S | Focus up/down in column (wraps) |
| Meta+Shift+A / D | Move window to previous/next column (lands under pointer) |
| Meta+Shift+W / S | Move window up/down in column |
| Meta+Ctrl+Shift+A / D | Swap column left/right (wraps) |
| Meta+Shift+L / Meta+Alt+Shift+L | Cycle the workspace layout (dwindle -> floating -> scrolling / back) |
| Meta+J | Toggle the split orientation (dwindle, togglesplit) |
| Meta+Ctrl++ / - | Column width; in dwindle the focused split ratio |
| Meta+R / Shift+R | Cycle configured column widths (colresize +conf / -conf) |
| Meta+Ctrl+Return | Fit focused column to full width (fit active) |
| Meta+Ctrl+Shift+X | Fit all columns on screen (fit all) |
| Meta+Alt+Return | Fit the focused column into view |
| Meta+Alt+A / D | Scroll one column left/right (move -col/+col) |
| Meta+Alt+PgUp / PgDn | Scroll the tape (move +/-px) |
| Meta+Alt+Home | Snap the tape to the nearest column |
| Meta+Alt+X | Freeze the tape of the current desktop (inhibit_scroll) |

Unassigned (implemented, bind in System Settings > Shortcuts > KWin):
`fit expand`, `fit toend`, `fit tobeg`, `fit visible`, `column center`,
`expel`, `promote`, `consume`, `consume_or_expel prev/next`.

## Config

The Configure button in the KWin Scripts chooser opens a reference page:
every shortcut and the usage notes for the three workspace modes. There is
deliberately nothing to configure — Omarchy behavioral defaults are locked
so the script cannot drift from the Hyprland/Omarchy contract. The page is
generated from the same keybinding table the script registers
(`src/lib/keyBindings/definition.ts`).

Power users can still tune kwinrc directly under the script's own group
(restart the script or log out afterwards):

```sh
kwriteconfig6 --file kwinrc --group Script-karusel --key columnWidth 0.49
kwriteconfig6 --file kwinrc --group Script-karusel --key gestureScroll true
```

Keys and defaults live in `src/lib/config/definition.ts`; `windowRules`
is a JSON string, `tiledDesktops` a regex string.

## Build & install

```sh
pnpm install --ignore-scripts
make build          # lint + tests + bundle + kcfg
make qjs-check      # parse the bundle with the real Qt 6 QJSEngine — KWin
                    # rejects object spread, Node tests don't (needs a
                    # distrobox "dev" with qt6-qtdeclarative-devel)
make install        # kpackagetool6 --type=KWin/Script --install=./package
```

Requires QtQuick 6.0, org.kde.kwin 3.0, org.kde.notification 1.0.

## Status

Behavior port complete across all three Omarchy workspace modes:
scrolling (tape: spawn, focus+tape, gestures, colresize,
expel/consume/promote, swapcol, all fit variants, snap, inhibit),
dwindle (tree, togglesplit, split ratio, swap, gaps)
and floating (in-place/cascade placement, open-rule floats), cycling
per workspace with Meta+Shift+L. Live Plasma validation still pending — see
the limitations below.