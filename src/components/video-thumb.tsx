import { Image } from 'expo-image';
import { getThumbnailAsync } from 'expo-video-thumbnails';
import { useEffect, useState } from 'react';
import { View, type ViewStyle } from 'react-native';

import type { Recipe } from '@/lib/types';

/** Frames already made, by video address, so a grid doesn't make them again. */
const made = new Map<string, Promise<string | null>>();

/** A still frame from a video (the start of its trimmed part), made once and kept. */
export function videoFrame(uri: string, atSeconds = 0) {
  const key = `${uri}#${atSeconds}`;
  let p = made.get(key);
  if (!p) {
    p = getThumbnailAsync(uri, { time: Math.max(0, Math.round(atSeconds * 1000)) + 100, quality: 0.6 }).then((t) => t.uri).catch(() => null);
    made.set(key, p);
  }
  return p;
}

/**
 * The cover of a video post (Aviv 2026-12-11: never a blank tile). The picked cover photo if there is one,
 * the first photo of a slideshow, or else a frame from the video itself.
 */
export function VideoThumb({ r, style }: { r: Pick<Recipe, 'cover' | 'slides' | 'video' | 'trim'>; style?: ViewStyle }) {
  const still = r.cover ?? r.slides?.[0];
  const [frame, setFrame] = useState<string | null>(null);
  useEffect(() => {
    if (still || !r.video) return;
    let on = true;
    videoFrame(r.video, r.trim?.[0] ?? 0).then((u) => { if (on) setFrame(u); });
    return () => { on = false; };
  }, [still, r.video, r.trim?.[0]]); // eslint-disable-line react-hooks/exhaustive-deps
  const src = still ?? frame;
  return (
    <View style={[{ flex: 1, backgroundColor: '#120C07', overflow: 'hidden' }, style]}>
      {src && <Image source={{ uri: src }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory-disk" transition={120} />}
    </View>
  );
}
