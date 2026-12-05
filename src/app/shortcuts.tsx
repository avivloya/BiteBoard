import { Linking, Platform, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Panel, T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { assistantSupported } from '@/lib/assistant';

// What to say. iPhone phrases come from plugins/voice-assistant/ChompoIntents.swift,
// Android ones from Google Assistant's built-in food logging (plugins/with-app-shortcuts.js).
const IOS = [
  { say: 'Hey Siri, log a banana in Chompo', what: 'Works out the calories and logs it. Common foods work in one go.' },
  { say: 'Hey Siri, log food in Chompo', what: 'Siri asks what you ate. Say anything, like “two eggs on toast and a latte”.' },
  { say: 'Hey Siri, how many calories do I have left in Chompo', what: 'Siri tells you out loud, without opening the app.' },
  { say: 'Hey Siri, snap my meal in Chompo', what: 'Opens the camera to snap your plate.' },
  { say: 'Hey Siri, what should I eat in Chompo', what: 'Asks Bitey for meal ideas.' },
];
const ANDROID = [
  { say: 'Hey Google, log a banana on Chompo', what: 'Works out the calories and logs it.' },
  { say: 'Hey Google, log that I ate chicken salad for lunch on Chompo', what: 'Logs it to lunch.' },
  { say: 'Hey Google, show my calories on Chompo', what: 'Opens your tracker.' },
  { say: 'Hey Google, open snap a meal on Chompo', what: 'Opens the camera to snap your plate.' },
  { say: 'Hey Google, open what to eat on Chompo', what: 'Asks Bitey for meal ideas.' },
];

/** How to talk to Chompo with Siri or Google Assistant. */
export default function Shortcuts() {
  const ios = Platform.OS === 'ios';
  const list = ios ? IOS : ANDROID;
  return (
    <Screen edges={[]} bg={Colors.surface}>
      <T variant="h2">{ios ? 'Siri' : 'Google Assistant'}</T>
      <T variant="muted">
        {ios
          ? 'Just say one of these. Nothing to set up. They also show in the Shortcuts app and Spotlight.'
          : 'Just say one of these. You can also long-press the Chompo icon for quick shortcuts. Google Assistant food logging works in English.'}
      </T>
      {!assistantSupported && <T style={{ color: Colors.warn }}>This needs the latest Chompo app build.</T>}
      {list.map((l) => (
        <Panel key={l.say} style={{ gap: 4 }}>
          <T style={{ fontWeight: '700' }}>“{l.say}”</T>
          <T variant="muted">{l.what}</T>
        </Panel>
      ))}
      {ios && (
        <View style={{ alignItems: 'flex-start' }}>
          <Button title="Open the Shortcuts app" kind="ghost" onPress={() => Linking.openURL('shortcuts://').catch(() => {})} />
        </View>
      )}
    </Screen>
  );
}
