import Svg, { Path } from 'react-native-svg';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { haptic } from '@/lib/haptics';
import { useTr } from '@/lib/i18n';

import { Glass, hasLiquidGlass } from './glass';
import { Press } from './press';

/** Text in the chosen language. Plain words and numbers are translated as one sentence; nested pieces one by one. */
export function T({ style, variant = 'body', children, ...rest }: TextProps & { variant?: 'title' | 'h2' | 'h3' | 'body' | 'muted' | 'label' | 'num' }) {
  const t = useTr();
  const list = Array.isArray(children) ? children : [children];
  const plain = list.every((c) => typeof c === 'string' || typeof c === 'number');
  const out = plain ? t(list.join('')) : list.map((c) => (typeof c === 'string' ? t(c) : c));
  // A bigger font than the variant's line height (like a 30 pt title on body text) would make wrapped lines overlap,
  // so give it a line height that fits.
  const flat = StyleSheet.flatten(style) as { fontSize?: number; lineHeight?: number } | undefined;
  const base = styles[variant] as { lineHeight?: number };
  const fit = flat?.fontSize && !flat.lineHeight && base.lineHeight && flat.fontSize > base.lineHeight - 4 ? { lineHeight: Math.round(flat.fontSize * 1.2) } : null;
  return <Text {...rest} style={[styles[variant], style, fit]}>{out}</Text>;
}

export function Button({
  title, onPress, kind = 'secondary', disabled, icon, style,
}: { title: string; onPress?: () => void; kind?: 'primary' | 'secondary' | 'ghost'; disabled?: boolean; icon?: ReactNode; style?: ViewStyle }) {
  const t = useTr();
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      feel={kind === 'primary' ? 'tap' : 'select'}
      disabled={disabled}
      style={({ pressed }) => [styles.btn, kind === 'primary' && styles.btnPrimary, kind === 'ghost' && styles.btnGhost, (pressed || disabled) && { opacity: disabled ? 0.5 : 0.9 }, style]}>
      {icon}
      <Text style={[styles.btnText, kind === 'primary' && { color: Colors.accentInk }]}>{t(title)}</Text>
    </Press>
  );
}

/** The brown "← Back" link at the top of every page that opens over another. */
export function BackButton({ color = Colors.ink, style }: { color?: string; style?: ViewStyle }) {
  const t = useTr();
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <Press onPress={back} feel="select" scale={0.92} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Back')}
      style={({ pressed }) => [{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, opacity: pressed ? 0.6 : 1 }, style]}>
      <Text style={{ color, fontSize: 20, fontWeight: '700', lineHeight: 22 }}>←</Text>
      <Text style={{ color, fontSize: 16, fontWeight: '700' }}>{t('Back')}</Text>
    </Press>
  );
}

export function Chip({ label, selected, onPress, feel = 'select', style }: { label: string; selected?: boolean; onPress?: () => void; feel?: 'select' | 'success'; style?: ViewStyle }) {
  const t = useTr();
  return (
    <Press onPress={onPress} feel={feel} scale={0.93} accessibilityState={{ selected }} style={[styles.chip, style, selected && styles.chipOn]}>
      <Text style={[styles.chipText, selected && { color: Colors.accentInk }]}>{t(label)}</Text>
    </Press>
  );
}

/** A tick box for consents. Never pre-ticked: the person has to tap it themselves. `children` is the label (can hold links). */
export function Check({ on, onChange, children, label }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode; label: string }) {
  return (
    <Press onPress={() => onChange(!on)} feel="select" scale={0.98} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: on ? Colors.accent : Colors.muted, backgroundColor: on ? Colors.accent : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
        {on && <Text style={{ color: Colors.accentInk, fontSize: 14, fontWeight: '800', lineHeight: 16 }}>✓</Text>}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Press>
  );
}

export function Panel({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  // On iOS 26 panels are real Liquid Glass; elsewhere a soft see-through cream.
  if (hasLiquidGlass) return <Glass strong style={[styles.panel, { backgroundColor: 'transparent' }, style ?? {}]}>{children}</Glass>;
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function Field({ label, ...rest }: TextInputProps & { label: string }) {
  const t = useTr();
  return (
    <View style={{ gap: 6 }}>
      <T variant="label" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 13 }}>{label}</T>
      <TextInput placeholderTextColor={Colors.muted} {...rest} placeholder={rest.placeholder && t(rest.placeholder)} style={[styles.input, rest.multiline && { minHeight: 96, textAlignVertical: 'top' }, rest.style]} />
    </View>
  );
}

/** Segmented control: one choice out of a few. */
export function Segmented<V extends string | number>({ options, value, onChange }: { options: { value: V; label: string }[]; value?: V; onChange: (v: V) => void }) {
  const t = useTr();
  return (
    <View style={styles.seg}>
      {options.map((o) => (
        <Press key={String(o.value)} feel="none" scale={0.95} onPress={() => { if (o.value !== value) haptic.select(); onChange(o.value); }} style={[styles.segItem, value === o.value && styles.segOn]} accessibilityState={{ selected: value === o.value }}>
          <Text style={[styles.segText, value === o.value && { color: Colors.ink }]}>{t(o.label)}</Text>
        </Press>
      ))}
    </View>
  );
}

export const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '700', color: Colors.ink, letterSpacing: -0.8 },
  h2: { fontSize: 24, fontWeight: '700', color: Colors.ink, letterSpacing: -0.5 },
  h3: { fontSize: 17, fontWeight: '700', color: Colors.ink },
  body: { fontSize: 15, color: Colors.ink, lineHeight: 21 },
  muted: { fontSize: 13, color: Colors.muted, lineHeight: 18 },
  label: { fontSize: 11, fontWeight: '700', color: Colors.muted, textTransform: 'uppercase', letterSpacing: 1 },
  num: { fontSize: 13, color: Colors.ink, fontVariant: ['tabular-nums'] },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 18, borderRadius: Radius.pill, borderWidth: 1, borderColor: 'transparent', backgroundColor: Colors.surface2 },
  btnPrimary: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  btnGhost: { backgroundColor: 'transparent', borderColor: 'transparent' },
  btnText: { fontSize: 15, fontWeight: '600', color: Colors.ink },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: Radius.pill },
  chipOn: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  chipText: { fontSize: 13, fontWeight: '600', color: Colors.muted },
  panel: { backgroundColor: Colors.surface2, borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.md },
  input: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: Colors.ink },
  seg: { flexDirection: 'row', backgroundColor: Colors.surface2, borderRadius: 16, padding: 4, gap: 4 },
  segItem: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  segOn: { backgroundColor: Colors.surface },
  segText: { fontSize: 14, fontWeight: '600', color: Colors.muted },
});

/** A + drawn as two lines, so it sits exactly in the middle of its circle (a typed "+" sits high/low depending on the font). */
export function PlusIcon({ size = 14, color = '#fff', weight = 2.4 }: { size?: number; color?: string; weight?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 3v18M3 12h18" stroke={color} strokeWidth={(weight * 24) / size} strokeLinecap="round" />
    </Svg>
  );
}

/** An ✕ drawn as two lines, centered exactly in its button (the typed ✕ sits off-center in many fonts). */
export function CloseIcon({ size = 14, color = '#fff', weight = 2.2 }: { size?: number; color?: string; weight?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M5 5l14 14M19 5L5 19" stroke={color} strokeWidth={(weight * 24) / size} strokeLinecap="round" />
    </Svg>
  );
}
