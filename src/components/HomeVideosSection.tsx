import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
} from 'react-native';
import { useColorScheme } from 'nativewind';
import { useTranslation } from 'react-i18next';
import {
  Video,
  Play,
  ShieldCheck,
  Calendar,
  Clock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react-native';
import { VideoUpload } from '../types';
import { filterHomeVideos, normalizeAdminVideoRole } from '../services/videoService';
import { getLanguageCode } from '../lib/translateEntity';
import DynamicText from './DynamicText';
import VideoPlayerModal, {
  isDirectPlayableVideoUrl,
  openExternalVideoUrl,
} from './VideoPlayerModal';

interface HomeVideosSectionProps {
  videos: VideoUpload[];
}

const INITIAL_VISIBLE_COUNT = 4;

function formatDuration(secs?: number): string {
  if (!secs || secs <= 0) return '';
  const mins = Math.floor(secs / 60);
  const rem = Math.floor(secs % 60);
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

function formatUploadDate(dateStr?: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const HomeVideosSection: React.FC<HomeVideosSectionProps> = ({ videos }) => {
  const { i18n } = useTranslation();
  const lang = getLanguageCode(i18n.language);
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';
  const [showAll, setShowAll] = useState(false);
  const [activeVideo, setActiveVideo] = useState<{ url: string; title: string } | null>(null);

  const visibleVideos = filterHomeVideos(videos);
  if (visibleVideos.length === 0) {
    return null;
  }

  const tr = (hi: string, ur: string, en: string) => {
    if (lang === 'hi') return hi;
    if (lang === 'ur') return ur;
    return en;
  };

  const displayedVideos = showAll
    ? visibleVideos
    : visibleVideos.slice(0, INITIAL_VISIBLE_COUNT);
  const hasMore = visibleVideos.length > INITIAL_VISIBLE_COUNT;

  const openVideo = async (url: string, title?: string) => {
    if (!url) return;
    if (isDirectPlayableVideoUrl(url)) {
      setActiveVideo({ url, title: title || '' });
      return;
    }
    await openExternalVideoUrl(url);
  };

  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 24,
        backgroundColor: isDark ? '#080d1a' : '#fafaf8',
      }}
    >
      {/* Section Header */}
      <View style={{ alignItems: 'center', marginBottom: 18 }}>
        <Text
          style={{
            fontSize: 10,
            fontWeight: '800',
            letterSpacing: 1.5,
            textTransform: 'uppercase',
            color: isDark ? '#c8a84b' : '#a0832e',
            marginBottom: 4,
          }}
        >
          {tr('वीडियो संदेश एवं झलकियाँ', 'ویڈیو پیغامات اور جھلکیاں', 'OFFICIAL VIDEO UPDATES')}
        </Text>
        <Text
          style={{
            fontSize: 20,
            fontWeight: '900',
            color: isDark ? '#f8fafc' : '#1a4230',
            textAlign: 'center',
            lineHeight: 26,
          }}
        >
          {tr('हमारी प्रमुख वीडियो', 'ہماری نمایاں ویڈیوز', 'Featured Videos')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 4 }}>
          <View style={{ width: 28, height: 2, borderRadius: 1, backgroundColor: '#c8a84b' }} />
          <Video size={14} color="#c8a84b" style={{ marginHorizontal: 6 }} />
          <View style={{ width: 28, height: 2, borderRadius: 1, backgroundColor: '#c8a84b' }} />
        </View>
        <Text
          style={{
            fontSize: 11,
            color: isDark ? '#94a3b8' : '#6b7280',
            textAlign: 'center',
            lineHeight: 16,
            marginTop: 2,
          }}
        >
          {tr(
            'ट्रस्ट के सेवा कार्यों, अभियानों और आधिकारिक संदेशों की झलकियाँ।',
            'ٹرسٹ کے فلاحی کاموں، مہمات اور سرکاری پیغامات کی جھلکیاں۔',
            'Official field highlights, announcements, and community service updates.'
          )}
        </Text>
      </View>

      {/* Video Cards */}
      <View style={{ gap: 14 }}>
        {displayedVideos.map((video) => {
          const videoUrl = (
            video.video_url ||
            video.video_link ||
            video.videoUrl ||
            video.videoLink ||
            ''
          ).trim();
          const thumbUrl = (video.thumbnail_url || video.thumbnailUrl || '').trim();
          const hasThumb = /^https?:\/\/.+/i.test(thumbUrl);
          const rawDescription =
            typeof video.extra_info === 'string' && video.extra_info.trim()
              ? video.extra_info.trim()
              : (video.description || '').trim();

          const roleLabel =
            normalizeAdminVideoRole(video.uploaded_by_role || video.uploadedByRole) ===
            'super_admin'
              ? tr('सुपर एडमिन', 'سپر ایڈمن', 'Super Admin')
              : tr('कार्यकारी एडमिन', 'ایگزیکٹو ایڈمن', 'Executive Admin');

          const durationText = formatDuration(video.duration);
          const dateText = formatUploadDate(video.created_at || video.createdAt);

          return (
            <View
              key={video.id}
              style={{
                backgroundColor: isDark ? '#1e293b' : '#ffffff',
                borderRadius: 20,
                overflow: 'hidden',
                borderWidth: 1,
                borderColor: isDark ? '#334155' : 'rgba(200,168,75,0.35)',
                shadowColor: '#000',
                shadowOpacity: isDark ? 0.25 : 0.06,
                shadowRadius: 8,
                elevation: 3,
              }}
            >
              {/* Thumbnail + Play Trigger */}
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => openVideo(videoUrl, video.title)}
                style={{
                  height: 184,
                  backgroundColor: '#091f15',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                }}
              >
                {hasThumb ? (
                  <Image
                    source={{ uri: thumbUrl }}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.78 }}
                    resizeMode="cover"
                  />
                ) : null}

                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 28,
                    backgroundColor: '#c8a84b',
                    alignItems: 'center',
                    justifyContent: 'center',
                    shadowColor: '#000',
                    shadowOpacity: 0.35,
                    shadowRadius: 8,
                    elevation: 6,
                  }}
                >
                  <Play color="#091f15" size={24} fill="#091f15" />
                </View>

                <View
                  style={{
                    marginTop: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    backgroundColor: 'rgba(0,0,0,0.68)',
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 999,
                  }}
                >
                  <Play color="#ffffff" size={11} fill="#ffffff" />
                  <Text style={{ color: '#ffffff', fontSize: 10, fontWeight: '800' }}>
                    {tr('वीडियो चलाएं', 'ویڈیو چلائیں', 'Watch Video')}
                  </Text>
                </View>

                {durationText ? (
                  <View
                    style={{
                      position: 'absolute',
                      bottom: 10,
                      right: 10,
                      backgroundColor: 'rgba(0,0,0,0.78)',
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Clock color="#c8a84b" size={10} />
                    <Text style={{ color: '#ffffff', fontSize: 10, fontWeight: '700' }}>
                      {durationText}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>

              {/* Card Body */}
              <View style={{ padding: 14, gap: 8 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <View
                    style={{
                      backgroundColor: 'rgba(200,168,75,0.16)',
                      borderWidth: 1,
                      borderColor: 'rgba(200,168,75,0.4)',
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 999,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: isDark ? '#e0c068' : '#1a4230' }}>
                      {video.category || 'General'}
                    </Text>
                  </View>

                  <View
                    style={{
                      backgroundColor: isDark ? 'rgba(16,185,129,0.14)' : 'rgba(26,66,48,0.08)',
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 999,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <ShieldCheck color={isDark ? '#4ade80' : '#1a4230'} size={11} />
                    <Text style={{ fontSize: 10, fontWeight: '700', color: isDark ? '#4ade80' : '#1a4230' }}>
                      {roleLabel}
                    </Text>
                  </View>
                </View>

                <DynamicText
                  text={video.title}
                  lang={lang}
                  fallback={video.title}
                  style={{
                    fontSize: 15,
                    fontWeight: '800',
                    color: isDark ? '#f8fafc' : '#1a4230',
                    lineHeight: 20,
                  }}
                  numberOfLines={2}
                />

                {rawDescription ? (
                  <DynamicText
                    text={rawDescription}
                    lang={lang}
                    fallback={rawDescription}
                    style={{
                      fontSize: 12,
                      color: isDark ? '#94a3b8' : '#6b7280',
                      lineHeight: 17,
                    }}
                    numberOfLines={3}
                  />
                ) : null}

                {(video.uploaded_by_name || dateText) ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingTop: 8,
                      borderTopWidth: 1,
                      borderTopColor: isDark ? '#334155' : 'rgba(26,60,44,0.08)',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: isDark ? '#cbd5e1' : '#1a4230',
                      }}
                      numberOfLines={1}
                    >
                      {video.uploaded_by_name || 'Admin'}
                    </Text>
                    {dateText ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Calendar color="#a0832e" size={11} />
                        <Text style={{ fontSize: 10, color: isDark ? '#94a3b8' : '#6b7280' }}>
                          {dateText}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>

      {hasMore && (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => setShowAll((prev) => !prev)}
          style={{
            marginTop: 14,
            backgroundColor: '#1a4230',
            paddingVertical: 11,
            paddingHorizontal: 18,
            borderRadius: 12,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '800' }}>
            {showAll
              ? tr('कम वीडियो दिखाएं', 'کم ویڈیوز دکھائیں', 'Show Fewer Videos')
              : tr(
                  `सभी वीडियो देखें (${visibleVideos.length})`,
                  `تمام ویڈیوز دیکھیں (${visibleVideos.length})`,
                  `View All Videos (${visibleVideos.length})`
                )}
          </Text>
          {showAll ? (
            <ChevronUp color="#c8a84b" size={15} />
          ) : (
            <ChevronDown color="#c8a84b" size={15} />
          )}
        </TouchableOpacity>
      )}

      <VideoPlayerModal
        visible={Boolean(activeVideo)}
        videoUrl={activeVideo?.url || null}
        title={activeVideo?.title}
        onClose={() => setActiveVideo(null)}
      />
    </View>
  );
};

export default HomeVideosSection;
