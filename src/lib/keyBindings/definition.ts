// Single source of truth for every karusel keybinding: the declarative
// table (keyBindingsDef) feeds both the runtime ShortcutHandler
// registration (getKeyBindings) and the generated Configure-info page
// (src/generators/configUi -> package/contents/ui/config.ui), so the
// two can never disagree.
interface KeyBindingDef {
    name: string;
    description: string;
    comment?: string;
    defaultKeySequence?: string;
    // lazy factory: getKeyBindings ties the closure to a live World/Actions
    action: (world: World, actions: Actions) => () => void;
}

const keyBindingsDef: KeyBindingDef[] = [
    {
        name: "window-toggle-floating",
        description: "Toggle floating",
        action: (world, actions) => () => world.do(actions.windowToggleFloating),
    },
    {
        name: "focus-left",
        description: "Move focus left",
        action: (world, actions) => () => world.doIfFocused(actions.focusLeft),
    },
    {
        name: "focus-right",
        description: "Move focus right",
        action: (world, actions) => () => world.doIfFocused(actions.focusRight),
    },
    {
        name: "focus-up",
        description: "Move focus up",
        action: (world, actions) => () => world.doIfFocused(actions.focusUp),
    },
    {
        name: "focus-down",
        description: "Move focus down",
        action: (world, actions) => () => world.doIfFocused(actions.focusDown),
    },
    {
        name: "window-move-left",
        description: "Move window to the previous column",
        comment: "hyprland moveTargetTo l: the window lands under the pointer",
        action: (world, actions) => () => world.doIfFocused(actions.windowMoveLeft),
    },
    {
        name: "window-move-right",
        description: "Move window to the next column",
        comment: "hyprland moveTargetTo r: the window lands under the pointer",
        action: (world, actions) => () => world.doIfFocused(actions.windowMoveRight),
    },
    {
        name: "window-move-up",
        description: "Move window up in its column",
        action: (world, actions) => () => world.doIfFocused(actions.windowMoveUp),
    },
    {
        name: "window-move-down",
        description: "Move window down in its column",
        action: (world, actions) => () => world.doIfFocused(actions.windowMoveDown),
    },
    {
        name: "column-swap-left",
        description: "Swap column with the one to the left",
        comment: "swapcol l; wraps around the tape ends",
        action: (world, actions) => () => world.doIfTiledFocused(actions.columnSwapLeft),
    },
    {
        name: "column-swap-right",
        description: "Swap column with the one to the right",
        comment: "swapcol r; wraps around the tape ends",
        action: (world, actions) => () => world.doIfTiledFocused(actions.columnSwapRight),
    },
    {
        name: "column-width-increase",
        description: "Increase column width",
        comment: "dwindle: raise the focused split ratio",
        action: (world, actions) => () => world.doIfFocused(actions.columnWidthIncrease),
    },
    {
        name: "column-width-decrease",
        description: "Decrease column width",
        comment: "dwindle: lower the focused split ratio",
        action: (world, actions) => () => world.doIfFocused(actions.columnWidthDecrease),
    },
    {
        name: "cycle-preset-widths",
        description: "Cycle column widths (colresize +conf)",
        action: (world, actions) => () => world.doIfTiledFocused(actions.cyclePresetWidths),
    },
    {
        name: "cycle-preset-widths-reverse",
        description: "Cycle column widths backwards (colresize -conf)",
        action: (world, actions) => () => world.doIfTiledFocused(actions.cyclePresetWidthsReverse),
    },
    {
        name: "column-width-maximize",
        description: "Fit the focused column to the full width",
        comment: "hyprland layoutmsg fit active",
        action: (world, actions) => () => world.doIfTiledFocused(actions.columnWidthMaximize),
    },
    {
        name: "fit-all",
        description: "Fit all columns on the screen",
        comment: "hyprland layoutmsg fit all",
        action: (world, actions) => () => world.do(actions.fitAll),
    },
    {
        name: "fit-expand",
        description: "Expand the focused column into the free space",
        comment: "hyprland layoutmsg fit expand",
        action: (world, actions) => () => world.doIfTiledFocused(actions.fitExpand),
    },
    {
        name: "fit-toend",
        description: "Fit columns from the focused one to the end",
        comment: "hyprland layoutmsg fit toend",
        action: (world, actions) => () => world.doIfTiledFocused(actions.fitToEnd),
    },
    {
        name: "fit-tobeg",
        description: "Fit columns from the start to the focused one",
        comment: "hyprland layoutmsg fit tobeg",
        action: (world, actions) => () => world.doIfTiledFocused(actions.fitToBeg),
    },
    {
        name: "fit-visible",
        description: "Fit the visible columns on the screen",
        comment: "hyprland layoutmsg fit visible",
        action: (world, actions) => () => world.do(actions.fitVisible),
    },
    {
        name: "column-center",
        description: "Center the focused column",
        comment: "hyprland layoutmsg center",
        action: (world, actions) => () => world.doIfTiledFocused(actions.columnCenter),
    },
    {
        name: "fit-into-view",
        description: "Fit the focused column into view",
        comment: "hyprland layoutmsg fit_into_view",
        action: (world, actions) => () => world.doIfTiledFocused(actions.fitIntoView),
    },
    {
        name: "window-expel",
        description: "Move the last window of the column to its own column",
        comment: "hyprland layoutmsg expel",
        action: (world, actions) => () => world.doIfTiledFocused(actions.windowExpel),
    },
    {
        name: "window-promote",
        description: "Move the focused window to its own new column",
        comment: "hyprland layoutmsg promote",
        action: (world, actions) => () => world.doIfTiledFocused(actions.windowPromote),
    },
    {
        name: "window-consume",
        description: "Move the first window of the next column into this one",
        comment: "hyprland layoutmsg consume",
        action: (world, actions) => () => world.doIfTiledFocused(actions.windowConsume),
    },
    {
        name: "consume-or-expel-prev",
        description: "Consume the previous column, or expel to it",
        comment: "hyprland layoutmsg consume_or_expel prev",
        action: (world, actions) => () => world.doIfTiledFocused(actions.consumeOrExpel(true)),
    },
    {
        name: "consume-or-expel-next",
        description: "Consume the next column, or expel to it",
        comment: "hyprland layoutmsg consume_or_expel next",
        action: (world, actions) => () => world.doIfTiledFocused(actions.consumeOrExpel(false)),
    },
    {
        name: "toggle-split",
        description: "Toggle the split orientation (dwindle)",
        comment: "omarchy SUPER + J: togglesplit",
        action: (world, actions) => () => world.doIfFocused(actions.toggleSplit),
    },
    {
        name: "swap-split",
        description: "Swap the focused pane's sides (dwindle)",
        comment: "hyprland layoutmsg swapsplit",
        action: (world, actions) => () => world.doIfFocused(actions.swapSplit),
    },
    {
        name: "cycle-layout",
        description: "Cycle the workspace layout",
        comment: "omarchy SUPER + L: dwindle -> floating -> scrolling (no default key: KDE owns Meta+L)",
        action: (world, actions) => () => world.do(actions.cycleLayout),
    },
    {
        name: "cycle-layout-back",
        description: "Cycle the workspace layout backwards",
        comment: "omarchy SUPER + ALT + L: cycles the layout back (no default key: Meta+Alt+L is the layout switch)",
        action: (world, actions) => () => world.do(actions.cycleLayoutBack),
    },
    {
        name: "scroll-left-column",
        description: "Scroll one column to the left",
        comment: "hyprland layoutmsg move -col",
        action: (world, actions) => () => world.do(actions.scrollLeftColumn),
    },
    {
        name: "scroll-right-column",
        description: "Scroll one column to the right",
        comment: "hyprland layoutmsg move +col",
        action: (world, actions) => () => world.do(actions.scrollRightColumn),
    },
    {
        name: "scroll-left",
        description: "Scroll left",
        action: (world, actions) => () => world.do(actions.scrollLeft),
    },
    {
        name: "scroll-right",
        description: "Scroll right",
        action: (world, actions) => () => world.do(actions.scrollRight),
    },
    {
        name: "snap-to-grid",
        description: "Snap the tape to the nearest column",
        action: (world, actions) => () => world.do(actions.snapToGrid),
    },
    {
        name: "inhibit-scroll",
        description: "Freeze the tape of the current desktop",
        comment: "hyprland layoutmsg inhibit_scroll",
        action: (world, actions) => () => world.do(actions.inhibitScroll),
    },
];

function getKeyBindings(world: World, actions: Actions): KeyBinding[] {
    return keyBindingsDef.map(({ name, description, comment, defaultKeySequence, action }) => ({
        name, description, comment, defaultKeySequence, action: action(world, actions),
    }));
}