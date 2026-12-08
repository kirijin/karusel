// Generates package/contents/ui/config.ui — the page shown when the user
// clicks Configure on Karusel in System Settings > KWin Scripts. It is an
// INFO page (all hotkeys + usage recommendations), deliberately not a
// settings form; source of truth is keyBindingsDef in
// src/lib/keyBindings/definition.ts so the table can never drift.
// Output goes to stdout; the Makefile redirects it.

function escapeXml(input: string) {
    return input
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function hotkeyRows() {
    const rows: string[] = [];
    for (const binding of keyBindingsDef) {
        const sequence = binding.defaultKeySequence !== undefined
            ? `<b>${escapeXml(binding.defaultKeySequence)}</b>`
            : "<i>unbound — assign in System Settings > Shortcuts > KWin</i>";
        const note = binding.comment !== undefined
            ? `<br/><span style=\"color:#707070; font-size:small;\">${escapeXml(binding.comment)}</span>`
            : "";
        rows.push(`            <tr><td>${sequence}</td><td>${escapeXml(binding.description)}${note}</td></tr>`);
    }
    return rows.join("\n");
}

function htmlBody() {
    return `<!DOCTYPE html>
<html><body>
<h2>Karusel — shortcuts & usage</h2>
<p>Hyprland's carousel (scrolling tape) for KWin with Omarchy's defaults:
every workspace starts in <b>scrolling</b>; <b>Meta+Shift+L</b> cycles
dwindle → floating → scrolling and back. Omarchy defaults are
locked — this page is a reference, not a settings form. Values can still be
tuned in <code>kwinrc</code> group <code>[Script-karusel]</code> via
<code>kwriteconfig6</code>; see the project README.</p>

<h3>Hotkeys</h3>
<table cellpadding="6">
            <tr><th>Shortcut</th><th>Action</th></tr>
${hotkeyRows()}
</table>

<h3>Usage notes</h3>
<ul>
<li><b>Scrolling (default):</b> windows stack in columns on a tape; the
viewport follows focus. Scroll with a 3-finger touchpad swipe, or
Meta+Alt+PgUp/PgDn; jump whole columns with Meta+Alt+A / Meta+Alt+D; snap
back to a column with Meta+Alt+Home.</li>
<li><b>Focus:</b> Meta+A / Meta+Ctrl+D / Meta+Ctrl+W / Meta+S move between
windows (wraps at the tape ends); Meta+Shift+arrows moves the window.</li>
<li><b>Modes:</b> Meta+Shift+L cycles the workspace layout — dwindle
(binary split tree), floating (windows come loose where they were tiled),
scrolling (the tape). Floating windows keep their tiles' geometry, inset.</li>
<li><b>Dwindle:</b> new windows split the focused pane; Meta+J flips the
split orientation, Meta+Ctrl+plus / Meta+Ctrl+minus move the split
boundary.</li>
<li><b>Floating:</b> Meta+Space toggles a window floating; on a floating
workspace new windows open centered, cascaded.</li>
<li><b>Look:</b> tiled windows keep their decorations; floating windows and
tiled windows look and move the same way.</li>
</ul>
</body></html>`;
}

const template = `<?xml version="1.0" encoding="UTF-8"?>
<ui version="4.0">
 <class>KWin::KaruselInfoForm</class>
 <widget class="QWidget" name="KWin::KaruselInfoForm">
  <property name="windowTitle">
   <string>Karusel — Shortcuts &amp; usage</string>
  </property>
  <layout class="QVBoxLayout" name="layout_root">
   <property name="leftMargin"><number>8</number></property>
   <property name="topMargin"><number>8</number></property>
   <property name="rightMargin"><number>8</number></property>
   <property name="bottomMargin"><number>8</number></property>
   <item>
    <widget class="QTextBrowser" name="infoBrowser">
     <property name="openExternalLinks"><bool>false</bool></property>
     <property name="html">
      <string notr="true">${escapeXml(htmlBody())}</string>
     </property>
    </widget>
   </item>
  </layout>
 </widget>
</ui>`;

console.log(template);