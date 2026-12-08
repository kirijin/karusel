class ShortcutAction {
    private readonly shortcutHandler: ShortcutHandler;

    constructor(keyBinding: ShortcutAction.KeyBinding, f: () => void) {
        this.shortcutHandler = ShortcutAction.initShortcutHandler(keyBinding);
        this.shortcutHandler.activated.connect(f);
    }

    public destroy() {
        this.shortcutHandler.destroy();
    }

    private static initShortcutHandler(keyBinding: ShortcutAction.KeyBinding) {
        // no default hotkeys: every action ships unassigned (KDE owns the
        // Meta combos); assignment is native, in System Settings -> Shortcuts
        return Qt.createQmlObject(
            `import QtQuick 6.0
import org.kde.kwin 3.0
ShortcutHandler {
    name: "karusel-${keyBinding.name}";
    text: "Karusel: ${keyBinding.description}";
}`,
            qmlBase,
        ) as ShortcutHandler;
    }
}

namespace ShortcutAction {
    export interface KeyBinding {
        name: string;
        description: string;
    }
}
