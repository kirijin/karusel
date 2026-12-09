# Geometry Change effect (vendored)

KWin animation for windows moved or resized by programs or scripts — every
karusel re-arrangement slides (OutExpo) instead of teleporting.

Vendored verbatim from
[peterfajdiga/kwin4_effect_geometry_change](https://github.com/peterfajdiga/kwin4_effect_geometry_change)
at upstream commit `398491e` (v1.5, 2026-04-11), by the original karousel
author. GPLv3 — see `LICENSE`. `package/` is untouched upstream code; install
and enable are wired into this repo's Makefile (`make install` installs both
the script and this effect, then enables it in kwinrc). The effect's own
options (Duration, CrossFade, ExcludedWindowClasses) live in System Settings →
Window Management → KWin Effects → Geometry Change.
