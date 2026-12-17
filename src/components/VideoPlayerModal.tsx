import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Linking,
  Alert,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as WebBrowser from 'expo-web-browser';
import { X, ExternalLink, AlertCircle } from 'lucide-react-native';

export interface VideoPlayerModalProps {
  visible: boolean;
  videoUrl: string | null;
  title?: string;
  onClose: () => void;
}

const DIRECT_VIDEO_EXT_RE = /\.(mp4|mov|m4v|webm|m3u8|mkv|avi|3gp)(\?|#|$)/i;

/**
 * Returns true when the URL points to a direct video stream/file (such as
 * Cloudinary `/video/upload/` or `.mp4`/`.m3u8`) that `expo-video` can play natively.
 */
export function isDirectPlayableVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (DIRECT_VIDEO_EXT_RE.test(trimmed)) return true;
  if (/res\.cloudinary\.com\/[^/]+\/video\//i.test(trimmed)) return true;
  if (/supabase\.co\/storage\/v1\/object\//i.test(trimmed)) return true;
  return false;
}

/**
 * Fallback helper for non-direct video links (e.g. YouTube, Instagram, Facebook).
 */
export async function openExternalVideoUrl(url: string): Promise<void> {
  if (!url) return;
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    Linking.openURL(url).catch(() =>
      Alert.alert('Unable to Open', 'Could not open the video link.')
    );
  }
}

const PlayerBody: React.FC<{
  videoUrl: string;
  title?: string;
  onClose: () => void;
}> = ({ videoUrl, title, onClose }) => {
  const player = useVideoPlayer(videoUrl, (p) => {
    p.loop = false;
    p.play();
  });

  const { status, error } = useEvent(player, 'statusChange', {
    status: player.status,
  });

  const handleOpenExternal = async () => {
    onClose();
    await openExternalVideoUrl(videoUrl);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />

      {/* Top Header Bar */}
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {title || 'Video'}
        </Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={handleOpenExternal}
            activeOpacity={0.8}
            style={styles.iconButton}
            accessibilityLabel="Open in browser"
          >
            <ExternalLink color="#cbd5e1" size={18} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.8}
            style={[styles.iconButton, styles.closeButton]}
            accessibilityLabel="Close video"
          >
            <X color="#ffffff" size={20} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Video Player Surface */}
      <View style={styles.playerWrapper}>
        {status === 'error' ? (
          <View style={styles.stateBox}>
            <AlertCircle color="#f87171" size={36} />
            <Text style={styles.errorTitle}>Could not play video in app</Text>
            <Text style={styles.errorSubtitle} numberOfLines={3}>
              {error?.message || 'This video format may not be supported for inline playback.'}
            </Text>
            <TouchableOpacity
              onPress={handleOpenExternal}
              activeOpacity={0.85}
              style={styles.fallbackButton}
            >
              <ExternalLink color="#091f15" size={16} />
              <Text style={styles.fallbackButtonText}>Open in Browser</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <VideoView
              style={styles.video}
              player={player}
              contentFit="contain"
              nativeControls
              fullscreenOptions={{ enable: true }}
            />
            {status === 'loading' && (
              <View style={styles.loadingOverlay} pointerEvents="none">
                <ActivityIndicator color="#c8a84b" size="large" />
                <Text style={styles.loadingText}>Loading video...</Text>
              </View>
            )}
          </>
        )}
      </View>
    </SafeAreaView>
  );
};

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  visible,
  videoUrl,
  title,
  onClose,
}) => {
  const isOpen = Boolean(visible && videoUrl);

  return (
    <Modal
      visible={isOpen}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {isOpen && videoUrl ? (
        <PlayerBody videoUrl={videoUrl} title={title} onClose={onClose} />
      ) : null}
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.12)',
    gap: 12,
  },
  title: {
    flex: 1,
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButton: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  playerWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000000',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    gap: 10,
  },
  loadingText: {
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: '600',
  },
  stateBox: {
    paddingHorizontal: 28,
    alignItems: 'center',
    gap: 10,
  },
  errorTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorSubtitle: {
    color: '#94a3b8',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  fallbackButton: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#c8a84b',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  fallbackButtonText: {
    color: '#091f15',
    fontSize: 13,
    fontWeight: '800',
  },
});

export default VideoPlayerModal;
