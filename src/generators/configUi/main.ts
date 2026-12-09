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

function actionRows() {
    const rows: string[] = [];
    for (const binding of keyBindingsDef) {
        rows.push(`            <tr><td>Karusel: ${escapeXml(binding.description)}</td></tr>`);
    }
    return rows.join("\n");
}

function htmlBody() {
    return `<!DOCTYPE html>
<html><body>
<h2>Karusel</h2>
<p>A scrolling carousel of columns: windows keep their own width, the
camera centers the focused column, minimize/close hands focus to the
neighbor and centers it. Two behaviors — the tape, and plain KWin
windows for anything floated.</p>

<h3>Hotkeys</h3>
<p><b>No default hotkeys</b> (KDE owns the Meta combos). Assign natively:
<b>System Settings → Shortcuts</b>, search <b>“Karusel”</b> — every action
below appears there with its own assign button.<br/>
<a href="file:///usr/share/applications/kcm_keys.desktop">Open System
Settings → Shortcuts</a></p>

<h3>Actions</h3>
<table cellpadding="4">
${actionRows()}
</table>

<h3>Notes</h3>
<ul>
<li>A column keeps the window's own width; resizing is free and sticks;
the camera re-centers on release.</li>
<li>Minimize/close frees the column and centers the auto-focused
neighbor; unminimize re-tiles at its own width.</li>
<li>Max window width: screen width − 8px.</li>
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