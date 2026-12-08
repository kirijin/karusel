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
        const note = binding.comment !== undefined
            ? `<br/><span style='color:#707070; font-size:small;'>${escapeXml(binding.comment)}</span>`
            : "";
        const actionName = `Karusel: ${escapeXml(binding.description)}`;
        rows.push(`            <tr><td>${actionName}</td><td>${escapeXml(binding.name)}${note}</td></tr>`);
    }
    return rows.join("\n");
}

function htmlBody() {
    return `<!DOCTYPE html>
<html><body>
<h2>Karusel — shortcuts &amp; usage</h2>
<p><b>No default hotkeys are set.</b> Hyprland's Meta combos collide with
default KDE shortcuts, so every action ships <i>unassigned</i>. Assign them
natively in <b>System Settings → Shortcuts</b>: search for
<b>“Karusel”</b> — each action listed below appears there with its own
assign button.<br/>
<a href="file:///usr/share/applications/kcm_keys.desktop">Open System
Settings → Shortcuts</a></p>
<p>Behavioral reference: niri's scrolling semantics first (windows keep
their own size, free resize, camera follows focus), then karousel's
mechanics; Omarchy config values are fallbacks only. Settings can still be
tuned in <code>kwinrc</code> group <code>[Script-karusel]</code> via
<code>kwriteconfig6</code>; see the project README.</p>

<h3>Actions (names as they appear in System Settings → Shortcuts)</h3>
<table cellpadding="6">
            <tr><th>Action</th><th>id / notes</th></tr>
${hotkeyRows()}
</table>

<h3>Usage notes</h3>
<ul>
<li><b>Scrolling (default):</b> windows stack in columns on a tape; a column
keeps the window's own width; the camera follows focus and recenters
content that fits. Scroll with a 3-finger touchpad swipe or the scroll
actions; snap back with the snap action.</li>
<li><b>Focus:</b> focus actions move between windows and wrap at the tape
ends; window-move actions move a window between/within columns.</li>
<li><b>Modes:</b> the cycle action switches the workspace layout — dwindle
(binary split tree), floating (windows come loose where they were tiled),
scrolling (the tape). Floating windows keep their tiles' geometry, inset.</li>
<li><b>Dwindle:</b> new windows split the focused pane; the toggle-split
action flips the split orientation; width actions move the split boundary.</li>
<li><b>Floating:</b> the toggle action makes a window float; on a floating
workspace new windows open centered, cascaded.</li>
<li><b>Look:</b> tiled windows keep their decorations; no default hotkey
interferes with KDE's own shortcuts.</li>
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
     <property name="openExternalLinks"><bool>true</bool></property>
     <property name="html">
      <string notr="true">${escapeXml(htmlBody())}</string>
     </property>
    </widget>
   </item>
  </layout>
 </widget>
</ui>`;

console.log(template);