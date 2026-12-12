import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

export const CREAM = '#F8EFE2';
export const OUTLINE = '#4A2E1C';

/** A line icon. With `outline` it gets a thin brown edge so it reads on any background, light or dark. */
export function Icon({ d, fill = 'none', color = CREAM, size = 24, width = 1.9, outline }: { d: string; fill?: string; color?: string; size?: number; width?: number; outline?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={outline ? s.iconShadow : undefined}>
      {outline && <Path d={d} fill="none" stroke={OUTLINE} strokeWidth={width + 2.2} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.85} />}
      <Path d={d} fill={fill} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const s = StyleSheet.create({
  iconShadow: { shadowColor: '#28140a', shadowOpacity: 0.4, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
});
