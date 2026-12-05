import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { Icon, VideoFeed } from '@/components/video-feed';
import { useSocial } from '@/lib/social-store';

/** Full-screen videos opened from search, a profile, saved videos or a message: swipe up and down, close top-left. */
export default function Watch() {
  const { posts, index } = useSocial((s) => s.watch);
  return (
    <VideoFeed posts={posts} initialIndex={index} top={
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
        <Icon d="M6 6l12 12M18 6L6 18" size={28} width={2.2} outline />
      </Pressable>
    } />
  );
}
