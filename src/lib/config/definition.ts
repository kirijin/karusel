const defaultWindowRules = `[
    {
        "class": "(org\\\\.kde\\\\.)?plasmashell",
        "tile": false
    },
    {
        "class": "(org\\\\.kde\\\\.)?polkit-kde-authentication-agent-1",
        "tile": false
    },
    {
        "class": "(org\\\\.kde\\\\.)?kded6",
        "tile": false
    },
    {
        "class": "(org\\\\.kde\\\\.)?kcalc",
        "tile": false
    },
    {
        "class": "(org\\\\.kde\\\\.)?kfind",
        "tile": true
    },
    {
        "class": "(org\\\\.kde\\\\.)?kruler",
        "tile": false
    },
    {
        "class": "(org\\\\.kde\\\\.)?krunner",
        "tile": false
    },
    {
        "class": "(org\\\\.kde\\\\.)?yakuake",
        "tile": false
    },
    {
        "class": "wl-copy|wl-paste",
        "caption": "wl-clipboard",
        "tile": false
    },
    {
        "class": "steam",
        "caption": "Steam Big Picture Mode",
        "tile": false
    },
    {
        "class": "zoom",
        "caption": "Zoom Cloud Meetings|zoom|zoom <2>",
        "tile": false
    },
    {
        "class": "jetbrains-.*",
        "caption": "splash",
        "tile": false
    },
    {
        "class": "jetbrains-.*",
        "caption": "Unstash Changes|Paths Affected by stash@.*",
        "tile": true
    }
]`;

// The configuration surface mirrors Hyprland's scrolling layout options; every
// default is Omarchy's shipped value ("no tweaks").
const configDef = [
    {
        name: "columnWidth",
        type: "Double",
        default: 0.49,
    },
    {
        name: "focusFitMethod",
        type: "Int",
        default: 1,
    },
    {
        name: "followFocus",
        type: "Int",
        default: 1,
    },
    {
        name: "followMinVisible",
        type: "Double",
        default: 0.4,
    },
    {
        name: "wrapFocus",
        type: "Bool",
        default: true,
    },
    {
        name: "wrapSwapcol",
        type: "Bool",
        default: true,
    },
    {
        name: "explicitColumnWidths",
        type: "String",
        default: "0.333, 0.5, 0.667, 1.0",
    },
    {
        name: "fullscreenOnOneColumn",
        type: "Bool",
        default: true,
    },
    {
        name: "gapsIn",
        type: "UInt",
        default: 5,
    },
    {
        name: "gestureScroll",
        type: "Bool",
        default: true,
    },
    {
        name: "gestureScrollInvert",
        type: "Bool",
        default: false,
    },
    {
        name: "gestureScrollStep",
        type: "UInt",
        default: 1920,
    },
    {
        name: "undecorate",
        type: "Bool",
        default: true,
    },
    {
        name: "offScreenOpacity",
        type: "UInt",
        default: 100,
    },
    {
        name: "untileOnDrag",
        type: "Bool",
        default: false,
    },
    {
        name: "tiledKeepBelow",
        type: "Bool",
        default: true,
    },
    {
        name: "skipSwitcher",
        type: "Bool",
        default: false,
    },
    {
        name: "reMaximize",
        type: "Bool",
        default: false,
    },
    {
        name: "windowRules",
        type: "String",
        default: defaultWindowRules,
    },
    {
        name: "tiledDesktops",
        type: "String",
        default: ".*",
    },
];