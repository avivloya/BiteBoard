import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Alert, Platform } from 'react-native';

import { keepVideo } from '@/lib/photos';

/** What came back from Chompo's camera roll: one video, or photos for a slideshow. */
export type GalleryPick = { kind: 'video'; uri: string } | { kind: 'photos'; uris: string[] };

/** A slideshow holds up to this many photos. */
export const MAX_SLIDES = 10;
/** Videos up to this size can be posted. */
export const MAX_VIDEO_MB = 50;

let pending: ((v: GalleryPick | null) => void) | null = null;

/**
 * Opens Chompo's own camera roll (brown, inside the app) instead of the phone's photo picker.
 * With `photos`, several photos can be picked for a slideshow; otherwise only videos.
 * The website can't look inside the camera roll, so there the phone's own picker opens.
 */
export function openGallery({ photos = true }: { photos?: boolean } = {}): Promise<GalleryPick | null> {
  if (Platform.OS === 'web') return pickOnWeb(photos);
  pending?.(null);
  return new Promise((resolve) => {
    pending = resolve;
    router.push({ pathname: '/gallery', params: { photos: photos ? '1' : '0' } });
  });
}

/** Called by the camera roll screen when it closes. */
export function finishGallery(v: GalleryPick | null) {
  pending?.(v);
  pending = null;
}

async function pickOnWeb(photos: boolean): Promise<GalleryPick | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: photos ? ['images', 'videos'] : ['videos'], allowsMultipleSelection: photos, selectionLimit: MAX_SLIDES, quality: 0.8,
  });
  if (res.canceled || !res.assets.length) return null;
  const vid = res.assets.find((a) => a.type === 'video');
  if (vid) return { kind: 'video', uri: vid.uri };
  return { kind: 'photos', uris: res.assets.map((a) => a.uri).slice(0, MAX_SLIDES) };
}

/** Checks a picked video's size and keeps a copy in the app. */
export async function keepPickedVideo(localUri: string) {
  try {
    const size = new File(localUri).size ?? 0;
    if (size > MAX_VIDEO_MB * 1024 * 1024) {
      Alert.alert('That video is too big', `Pick one under ${MAX_VIDEO_MB} MB, or trim it to a minute or two.`);
      return null;
    }
  } catch {}
  return keepVideo(localUri);
}

/**
 * Makes a camera-roll video playable and postable: copies it into the app's cache first.
 * iPhone gives back either a file:// link inside Photos, a bare /path (slow-mo and edited videos), or a link
 * with a #fragment; the video player and file copy can't use those directly (Aviv's TestFlight 2026-12-11:
 * black preview with a crossed-out play icon, and Next did nothing). Returns null if the file can't be read.
 */
export async function cachePickedVideo(localUri: string) {
  if (Platform.OS === 'web') return localUri;
  let src = localUri.split('#')[0];
  if (src.startsWith('/')) src = `file://${src}`;
  try {
    const dir = new Directory(Paths.cache, 'picked-videos');
    if (!dir.exists) dir.create({ intermediates: true });
    for (const old of dir.list()) { try { old.delete(); } catch {} }
    const ext = (src.split('.').pop() || 'mov').split('?')[0].toLowerCase();
    const dest = new File(dir, `pick-${Date.now()}.${/^(mov|mp4|m4v)$/.test(ext) ? ext : 'mov'}`);
    await new File(src).copy(dest);
    return dest.exists && (dest.size ?? 0) > 0 ? dest.uri : null;
  } catch {
    return null;
  }
}

/** The phone's own video picker, which always hands back a readable copy. Used when a camera-roll video can't be read. */
export async function pickVideoWithSystem() {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: false, quality: 1 }).catch(() => null);
  if (!res || res.canceled || !res.assets.length) return null;
  return res.assets[0].uri;
}

/** Shrinks a photo to phone-screen size as a JPEG (so iPhone HEIC photos work everywhere) and keeps it in the app. */
export async function keepSlide(localUri: string, width?: number) {
  if (Platform.OS === 'web') return localUri;
  const ctx = ImageManipulator.manipulate(localUri);
  if (!width || width > 1080) ctx.resize({ width: 1080 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
  const dir = new Directory(Paths.document, 'recipe-photos');
  if (!dir.exists) dir.create({ intermediates: true });
  const dest = new File(dir, `slide-${Date.now()}-${Math.round(Math.random() * 1e6)}.jpg`);
  await new File(out.uri).copy(dest);
  return dest.uri;
}

/** Slides travel between screens as JSON; anything that doesn't look right is dropped. */
export const slidesFromParam = (s?: string): string[] | undefined => {
  try {
    const a = JSON.parse(s ?? '') as string[];
    return Array.isArray(a) && a.length ? a.filter((x) => typeof x === 'string' && x).slice(0, MAX_SLIDES) : undefined;
  } catch { return undefined; }
};
