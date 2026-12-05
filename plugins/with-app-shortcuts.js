// Android app shortcuts: long-press the Chompo icon to jump straight to snapping a meal,
// logging by voice or the tracker. Each shortcut opens a chompo:// link, which Expo Router turns into a screen.
//
// Google Assistant (App Actions) uses the same file:
//  - "Hey Google, log a banana on Chompo" / "Hey Google, log that I ate chicken for dinner on Chompo"
//    -> RECORD_FOOD_OBSERVATION -> chompo://voice-log?log=banana (the app estimates and logs it)
//  - "Hey Google, how many calories have I had on Chompo" -> GET_FOOD_OBSERVATION -> chompo://today
//  - "Hey Google, open snap a meal on Chompo" -> OPEN_APP_FEATURE, matched to the shortcuts below.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

const SHORTCUTS = [
  { id: 'snap', short: 'Snap a meal', long: 'Snap a meal', url: 'chompo://snap', say: ['snap a meal', 'snap', 'camera', 'meal camera', 'photo of my meal'] },
  { id: 'voice', short: 'Log by voice', long: 'Log a meal by voice', url: 'chompo://voice-log', say: ['log by voice', 'log food', 'log a meal', 'food log'] },
  { id: 'today', short: 'Calories left', long: 'See calories left today', url: 'chompo://today', say: ['calories left', 'tracker', 'today', 'my calories', 'calorie counter'] },
  { id: 'coach', short: 'What to eat', long: 'Ask what to eat next', url: 'chompo://coach', say: ['what to eat', 'meal ideas', 'coach', 'bitey'] },
];

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, "\\'");

const capabilities = (pkg) => `
  <capability android:name="actions.intent.RECORD_FOOD_OBSERVATION">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="${pkg}">
      <url-template android:value="chompo://voice-log{?log,meal}" />
      <parameter android:name="foodObservation.aboutFood.name" android:key="log" android:required="true" />
      <parameter android:name="foodObservation.forMeal" android:key="meal" />
    </intent>
    <intent android:action="android.intent.action.VIEW" android:targetPackage="${pkg}" android:data="chompo://voice-log" />
  </capability>
  <capability android:name="actions.intent.GET_FOOD_OBSERVATION">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="${pkg}" android:data="chompo://today" />
  </capability>
  <capability android:name="actions.intent.OPEN_APP_FEATURE">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="${pkg}">
      <url-template android:value="chompo://{feature}" />
      <parameter android:name="feature" android:key="feature" android:required="true" />
    </intent>
    <intent android:action="android.intent.action.VIEW" android:targetPackage="${pkg}" android:data="chompo://today" />
  </capability>`;

const xml = (pkg) => `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
${capabilities(pkg)}
${SHORTCUTS.map((s) => `  <shortcut android:shortcutId="${s.id}" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/shortcut_${s.id}_short" android:shortcutLongLabel="@string/shortcut_${s.id}_long">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="${pkg}" android:data="${s.url}" />
    <capability-binding android:key="actions.intent.OPEN_APP_FEATURE">
      <parameter-binding android:key="feature" android:value="@array/shortcut_${s.id}_say" />
    </capability-binding>
  </shortcut>`).join('\n')}
</shortcuts>
`;

module.exports = function withAppShortcuts(config) {
  config = withAndroidManifest(config, (c) => {
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults);
    main['meta-data'] = (main['meta-data'] ?? []).filter((m) => m.$['android:name'] !== 'android.app.shortcuts');
    main['meta-data'].push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/shortcuts' } });
    return c;
  });
  config = withDangerousMod(config, ['android', async (c) => {
    const res = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res');
    fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
    fs.writeFileSync(path.join(res, 'xml/shortcuts.xml'), xml(c.android?.package ?? 'com.avivloya.chompo'));
    fs.mkdirSync(path.join(res, 'values'), { recursive: true });
    const strings = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${SHORTCUTS.map((s) => `  <string name="shortcut_${s.id}_short">${s.short}</string>\n  <string name="shortcut_${s.id}_long">${s.long}</string>`).join('\n')}\n</resources>\n`;
    fs.writeFileSync(path.join(res, 'values/shortcut_strings.xml'), strings);
    // What people can say for each shortcut ("Hey Google, open snap a meal on Chompo").
    const arrays = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${SHORTCUTS.map((s) => `  <string-array name="shortcut_${s.id}_say">\n${s.say.map((w) => `    <item>${esc(w)}</item>`).join('\n')}\n  </string-array>`).join('\n')}\n</resources>\n`;
    fs.writeFileSync(path.join(res, 'values/shortcut_arrays.xml'), arrays);
    return c;
  }]);
  return config;
};
