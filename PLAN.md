# Status: implemented

All three modes from this plan are implemented and tested:
- ModesManager + per-desktop mode cycling (Meta+Shift+L / Meta+Alt+Shift+L,
  Omarchy's dwindle -> floating -> scrolling order, KDE owns Meta+L) —
  `src/lib/modes/ModesManager.ts`
- FloatingMode — `src/lib/modes/FloatingMode.ts`
  (`workspace-modes.lua` placement math)
- DwindleTree + ClientState.Dwindled — `src/lib/layout/dwindle/`,
  `src/lib/world/clientState/Dwindled.ts` (DwindleAlgorithm port)
- mode-aware focus/swap/width dispatch in `src/lib/keyBindings/Actions.ts`

Remaining work (known limitations):
- mode persistence: KWin scripts cannot write files, so modes are
  per-session; every workspace starts in scrolling (karusel's default)
- live Plasma validation pending (no KWin session in the dev loop);
  the mocked-world suites cover the transitions
- `smart_resizing`, `use_active_for_splits`, split bias, preselect: not
  ported (non-defaults in every config path exercised)

---

# Plan: porting Omarchy's tiling (dwindle) and floating modes to Karusel

Phase 1 (carousel / Hyprland scrolling layout) is complete. This document
plans the next two modes, both from the same Omarchy reality
(`omacom/omarchy`, quattro branch):

- modes are **per workspace**: `omarchy-hyprland-workspace-layout-toggle`
  cycles `dwindle -> floating -> scrolling -> dwindle` (Super+L /
  Super+Alt+L / XF86Display);
- the mode of a workspace is saved under
  `~/.local/state/omarchy/workspace-layouts/<id>.lua` and restored on
  the next boot (`workspace-layouts.lua` -> `o.workspace_mode`).
- in KWin terms, a "workspace" is a KDE virtual desktop (karusel already
  has one Grid per desktop).

## Mode 2: Tiling (dwindle)

### Behavioral spec to port

Hyprland's dwindle: recursive binary-split layout, initial split toggles
`togglesplit` (Super+J), `preserve_split` (Omarchy default true), plus
the `layout.dwindle` options `smart_split`, `smart_resizing`,
`split_width_multiplier` (1), `use_active_for_splits`, `default_split_ratio`
(1.2 in Hyprland? verify against the loaded config), `force_split`,
`special_scale_factor`. Omarchy's shipped values beyond preserve_split:
`default_split_ratio`… read `default/hypr/looknfeel.lua` `dwindle = {}`
block (already cloned in this repo's research notes). Workspace corners,
window swap (Super+Shift+arrows = `window swap l/r`), `togglesplit`
changes the next split orientation; recalc keeps the tree balanced and
window sizes follow split ratios with `gaps_in` 5, `gaps_out` 10.

### KWin mapping

Karousel has no tree. Two options:

- **A (behavioral, recommended):** replace the tape model with a
  per-desktop binary tree (EWMH-ish dwindle): keep a recursive
  `SplitNode` (horizontal/vertical split, ratio, children), windows are
  leaves; `togglesplit` flips the orientation of the node where the
  focused window lives; focus navigation l/r/u/d walks the tree to the
  geometric neighbor; window swap exchanges subtrees; a window move
  re-inserts at the neighbor. Geometry = the existing `arrange` path
  with the same gaps/undecoration knobs. This is ~250 lines of new
  layout code reusing Window/ClientWrapper/FocusPassing/Tiled unchanged.
- **B (implementation shortcut):** drive KWin's native Quick Tiling
  (kwin tiles) to express a dwindle tree. Rejected: kwin's tile model
  doesn't do arbitrary ratios or `togglesplit`, and the layout is not
  introspectable enough for `swap l/r`.

Trade-off: A is real work but keeps parity; B is a leaky abstraction.
Choose A. The `dwindle` block of the tree recomputes on window add/remove
only (Hyprland's behavior: existing window sizes change only when the
tree restructures, barring `smart_resizing`).

### Deliverable shape

- `src/lib/layout/dwindle/DwindleTree.ts` (pure: insert node, toggle
  split, swap, neighbor queries, geometry) — unit-tested like Tape.ts.
- `Grid` gains a `mode: 'scrolling' | 'dwindle'` per desktop; mode
  switching: evacuate the tape into the tree start (workarea) and back;
  keep the window rule/desktop machinery untouched.
- Keybindings: Super+J togglesplit, Super+Swap, arrows for neighbors;
  `dwindle` actions live alongside the scrolling ones; the toggle
  shortcut (Meta+Shift+L; KDE's Meta+L is Lock Session) cycles modes
  per desktop and persists
  `~/.local/state/karusel/modes/<desktop>.json`.

## Mode 3: Floating

### Behavioral spec to port

`default/hypr/workspace-modes.lua` (623 lines, already read in full):

- a floating **workspace** floats every tiled window: it tags them
  (`omarchy-mode-floated`), then floats each and places it **where it
  was tiled** — inset `IN_PLACE_INSET` (10px) and lowered by the
  titlebar height — unless the window "fills" the screen
  (`LONE_SHARE` 0.8) or is not fully in view, in which case it gets
  `min(1100, 0.64w) x min(760, 0.68h)` at the monitor center, cascaded
  36px per window, 4 slots.
- new windows on the workspace float at once via dynamic window rules
  (`float`, `size`, `move`, tag `omarchy-mode-opened`), center-cascade;
  on mode end, only the mode's own windows are re-tiled.
- floating workspaces get shadows on + full opacity; a window carried
  out of the workspace loses the floating shadow/opacity tags.
- every floating window gets a titlebar (hyprbars, 30px) on any
  workspace; tiled windows keep none.
- the mode remembers the workspace's tiled layout and restores it when
  the mode ends.

### KWin mapping

- Per-desktop mode bit `floating`. Tagging: KWin has no window tags —
  track mode-owned windows in a per-desktop `Set<KwinClient>`, plus the
  mode's open-rule behavior via a captured "was floating before" set
  mirroring `on_floating_workspace`.
- `place()` already exists in ClientWrapper; the cascade and
  center-size math port 1:1 into a `FloatingMode` helper (unit-testable
  pure function: given monitor area + previous cascade slots, return the
  rect).
- Open rules: KWin scripting has no dynamic window rules; implement the
  open-float placement in `ClientManager.addClient` when the desktop is
  in floating mode (check `shouldTile` → force Floating state + place at
  cascade slot), which is exactly what the window rules achieve in
  Hyprland.
- Titlebars: KWin cannot inject external titlebars; floated windows get
  KWin decorations back (`noBorder = false` — already the karusel
  behavior), which is the KDE equivalent of hyprbars. Keep Omarchy's
  placement inset accounting for the KDE titlebar height (~30px).
- Shadows/opacity: `kwinClient.shadow` is not script-controllable on
  Wayland; skip shadows, apply the opacity rule (1.0 for mode-floated
  windows, and only when `window-glassy` toggle is off — that toggle is
  an Omarchy theming extra, out of scope).
- Mode switch UI: Meta+Shift+L cycles per desktop, persisted.

### Deliverable shape

- `src/lib/modes/FloatingMode.ts`: per-desktop state (owned windows,
  cascade counter, open-placement), `enter()`/`exit()` (exit re-tiles
  owned windows), placement pure functions.
- `ClientManager.addClient` + `workspace.ts` hooks consult the current
  desktop's mode; `toggleFloatingClient` stays available.
- `src/lib/modes/ModesManager.ts`: mode registry (scrolling = tape,
  dwindle = tree, floating), persistence, the cycling action.

## Cross-mode invariants (all three phases)

- Reference priority (2026-12-08, final): niri's carousel is the primary
  borrowing source, karousel is the implementation option and source of
  ideas, KWin is the canonical window manager. Omarchy is dropped
  completely, along with its dwindle mode and the workspace-mode cycle:
  two behaviors only — the niri carousel tape and plain KWin windows
  (floated). Code stays minimal: no room for misbehaviour.
- No default hotkeys: every action ships unassigned (Hyprland Meta combos
  collide with KDE defaults); assignment is native (System Settings →
  Shortcuts, search "Karusel").

- decorations: tiled windows keep their decorations in every mode
  (undecoration removed in 0.1.4).
- `gaps_in 5` between windows; outer spacing 8px top/bottom, 16px
  left/right (tiling-area margins; dwindle adds `gaps_in` at the
  horizontal screen edges only, matching the tape's inset).
- window rules, docks, transients, desktops/activities handling stay in
  the shared world layer; only the geometry engine is per-mode.
- Tests: each mode gets pure math units + one integration flow test;
  running modes must pass the same harness as today (`run-ts.sh`).

## Suggested order

1. ModesManager + persistence + mode cycling (Meta+L), with only
   scrolling implemented — gives the toggle skeleton.
2. FloatingMode (simpler than dwindle; reuses placement + existing
   Floating state).
3. DwindleTree (the biggest new code) + dwindle keybindings.
4. Live-test all three in a Plasma session, then cut the release.