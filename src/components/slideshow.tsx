import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { VideoTexts } from '@/components/video-texts';
import { soundFile } from '@/lib/sounds';
import type { VideoText } from '@/lib/types';

/** Each photo shows for this long before the next one slides in. */
export const SLIDE_SECS = 2.5;

/**
 * A photo slideshow post: photos slide by on their own with a Chompo sound playing, and you can swipe them.
 * Like a video, it only plays when `autoPlay` and `active`.
 */
export function Slideshow({ slides, style, autoPlay = false, active = true, muted = false, music, mvol = 0.8, texts, onPress, dots = true }: {
  slides: string[]; style?: ViewStyle; autoPlay?: boolean; active?: boolean; muted?: boolean;
  music?: string; mvol?: number; texts?: VideoText[]; onPress?: () => void; dots?: boolean;
}) {
  const [w, setW] = useState(0);
  const [i, setI] = useState(0);
  const list = useRef<FlatList<string>>(null);
  const touching = useRef(false);
  const at = useRef(0);
  // Stops (and goes quiet) when another screen opens on top.
  const focused = useIsFocused();
  const playing = autoPlay && active && focused;

  // Move to the next photo every few seconds, looping back to the first.
  useEffect(() => {
    if (!playing || slides.length < 2 || !w) return;
    const t = setInterval(() => {
      if (touching.current) return;
      const next = (at.current + 1) % slides.length;
      at.current = next;
      setI(next);
      list.current?.scrollToOffset({ offset: next * w, animated: next !== 0 });
    }, SLIDE_SECS * 1000);
    return () => clearInterval(t);
  }, [playing, slides.length, w]);

  // The sound plays while the slideshow is on screen.
  const audio = useAudioPlayer(soundFile(music));
  useEffect(() => { audio.loop = true; audio.volume = Math.max(0, Math.min(1, mvol)); audio.muted = muted; }, [audio, mvol, muted]);
  useEffect(() => {
    if (!music || !playing) { audio.pause(); return; }
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    audio.play();
    return () => audio.pause();
  }, [audio, music, playing]);

  return (
    <View style={[{ width: '100%', overflow: 'hidden', backgroundColor: '#120C07' }, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <FlatList ref={list} data={slides} horizontal style={{ flex: 1 }} pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(u, n) => `${n}:${u}`}
          getItemLayout={(_, n) => ({ length: w, offset: w * n, index: n })}
          onScrollBeginDrag={() => { touching.current = true; }}
          onMomentumScrollEnd={(e) => { touching.current = false; at.current = Math.round(e.nativeEvent.contentOffset.x / w); setI(at.current); }}
          renderItem={({ item }) => (
            <Pressable onPress={onPress} disabled={!onPress} style={{ width: w, height: '100%' }} accessibilityLabel="Photo">
              <Image accessibilityLabel="Photo" source={{ uri: item }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
            </Pressable>
          )} />
      )}
      {!!texts?.length && <VideoTexts texts={texts} />}
      {dots && slides.length > 1 && (
        <View pointerEvents="none" style={s.dots}>
          {slides.map((_, n) => <View key={n} style={[s.dot, n === i && s.dotOn]} />)}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  dots: { position: 'absolute', top: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.45)' },
  dotOn: { width: 16, backgroundColor: '#E2CEB1' },
});
