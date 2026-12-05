import { requireOptionalNativeModule } from 'expo';

// Native helper (modules/video-join) that joins clips filmed with different cameras into one video.
// Missing in Expo Go and older builds, so flipping the camera between takes is hidden there.
const VideoJoin = requireOptionalNativeModule<{ join(uris: string[]): Promise<string> }>('VideoJoin');

export const canJoinVideos = !!VideoJoin;

export async function joinVideos(uris: string[]): Promise<string> {
  if (uris.length === 1) return uris[0];
  if (!VideoJoin) throw new Error('Joining clips needs the latest Chompo app');
  return VideoJoin.join(uris);
}
