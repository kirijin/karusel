interface Config {
    // niri carousel options (hyprland-scrolling-derived names)
    columnWidth: number;
    focusFitMethod: number;
    followFocus: number;
    followMinVisible: number;
    wrapFocus: boolean;
    wrapSwapcol: boolean;
    explicitColumnWidths: string;
    gapsIn: number;

    // KWin integration
    gestureScroll: boolean;
    gestureScrollInvert: boolean;
    gestureScrollStep: number;
    windowRules: string;
    tiledDesktops: string;
}