interface KeyBinding {
    name: string;
    description: string;
    comment?: string;
    defaultKeySequence?: string;
    action: () => void;
}

function catchWrap(f: () => void) {
    return () => {
        try {
            f();
        } catch (error: any) {
            log(error);
            log(error.stack);
        }
    };
}

function registerKeyBinding(shortcutActions: ShortcutAction[], keyBinding: KeyBinding) {
    shortcutActions.push(new ShortcutAction(
        keyBinding,
        catchWrap(keyBinding.action),
    ));
}

function registerKeyBindings(world: World, config: Actions.Config) {
    const actions = new Actions(config, world);
    const shortcutActions: ShortcutAction[] = [];

    for (const keyBinding of getKeyBindings(world, actions)) {
        registerKeyBinding(shortcutActions, keyBinding);
    }

    return shortcutActions;
}