# Karusel

KWin script replicating **Hyprland's scrolling layout** (the "carousel" tape)
**the niri way** — no tweaks, no mode system, no extra machinery.

Two bases went in:

- Karousel v0.18 (Peter Fajdiga) — the KWin window-management core:
  per-desktop grids, virtual desktops/activities, transients, docks,
  window rules, docking, pinning, focus passing, the test harness.
- Hyprland `ScrollingAlgorithm.cpp` + `ScrollTapeController.cpp`
  (main, as of Dec 2026) — the tape semantics, ported function by
  function. Behavioral reference priority: **niri's carousel first**
  (windows keep their own size, free resize, camera follows focus),
  karousel's KWin mechanics second; Omarchy config values are fallbacks
  only and its mode system is gone.

## Behavior (niri-first scrolling contract)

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
- Focus actions jump columns/windows; focus **wraps** at the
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
- No default keybindings: every action is assigned natively in
  System Settings → Shortcuts (Hyprland's Meta combos collide with KDE's).

## Key bindings

**No default hotkeys are set.** Hyprland's Meta combos collide with default
KDE shortcuts, so every karusel action ships unassigned and nothing interferes
with the desktop. Assign natively:

- System Settings → Shortcuts → search **"Karusel"** — each action appears
  there with its own assign button (33 actions: focus/window moves, column
  width, fit variants, scroll, snap, consume/expel, floating).
- Or: `kcmshell6 kcm_keys`.

The actions (search names) and what they do are listed on the script's
Configure page in the KWin Scripts chooser.

## Config

The Configure button in the KWin Scripts chooser opens a reference page:
every action (with its Shortcuts search name) and the usage notes for the
one layout (the tape). There is deliberately nothing to configure — behavior
defaults are locked (niri-first) and hotkeys are assigned natively. The page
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

Two behaviors, nothing else: the niri-style carousel tape (spawn beside
focused, own-size columns, free persistent resize, camera follows focus,
colresize, expel/consume/promote, swapcol, fit variants, snap, inhibit)
and plain KWin windows for everything floated. No mode system, no dwindle,
no default hotkeys. Live Plasma validation ongoing.

## Animations

Window moves animate via the companion effect
[`kwin4_effect_geometry_change`](https://github.com/peterfajdiga/kwin4_effect_geometry_change)
(same author as karousel, proven karousel pairing): every karusel
re-arrangement — focus, spawn, close/minimize refit, resize-finish, snap,
swap — slides with an OutExpo camera glide instead of teleporting. Install:
clone the repo, `make install` (KWin/Effect package into
`~/.local/share/kwin/effects`), enable once:

```sh
kwriteconfig6 --file kwinrc --group Plugins --key kwin4_effect_geometry_changeEnabled true
```

Then restart the session (a fresh compositor scans and auto-loads it; if the
current compositor misses it after reconfigure, force once via
`gdbus call --session --dest org.kde.KWin --object-path /Effects --method org.kde.kwin.Effects.loadEffect kwin4_effect_geometry_change`).
Tune its Duration (default 250 ms) in System Settings → Window Management →
KWin Effects → Geometry Change. User drags are never animated; minimized
windows and krunner/yakuake are excluded by the effect itself.