import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  RefreshControl,
  Linking,
  Share,
  DeviceEventEmitter,
  KeyboardAvoidingView,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useColorScheme } from 'nativewind';
import { useTranslation } from 'react-i18next';
import {
  Video,
  PlusCircle,
  Play,
  Trash2,
  Edit2,
  Copy,
  Check,
  ExternalLink,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Film,
  Sparkles,
  CloudUpload,
  Camera,
  Image as ImageIcon,
  X,
  Database,
  ShieldAlert,
} from 'lucide-react-native';
import { useAppState } from '../../../src/context/AppStateProvider';
import {
  getVideoUploads,
  createVideoUpload,
  updateVideoUpload,
  deleteVideoUpload,
  normalizeAdminVideoRole,
  deriveVideoThumbnailUrl,
  VideoUpload,
} from '../../../src/services/videoService';
import { uploadVideoAssetToCloudinary } from '../../../src/services/storageService';
import { getLanguageCode } from '../../../src/lib/translateEntity';
import { copyToClipboard } from '../../../src/lib/clipboard';
import VideoPlayerModal, {
  isDirectPlayableVideoUrl,
  openExternalVideoUrl,
} from '../../../src/components/VideoPlayerModal';

export const VIDEO_UPDATED_EVENT = 'mfct:videos-updated';

const CATEGORIES = [
  'General',
  'Awareness Campaign',
  'Welfare & Aid Distribution',
  'Medical & Emergency Relief',
  'Success Stories & Testimonials',
  'Annual & District Meetings',
  'Education & Youth',
  'Other',
];

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(secs?: number): string {
  if (!secs || secs <= 0) return '';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export default function VideoUploadAdminScreen() {
  const { i18n } = useTranslation();
  const lang = getLanguageCode(i18n.language);
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';
  const { activeUser, currentRole } = useAppState();

  const tr = (hi: string, ur: string, en: string) => {
    if (lang === 'hi') return hi;
    if (lang === 'ur') return ur;
    return en;
  };

  const normalizedRole =
    normalizeAdminVideoRole(activeUser?.role) ||
    normalizeAdminVideoRole(currentRole) ||
    '';

  const isSuperOrExecutive =
    normalizedRole === 'super_admin' || normalizedRole === 'executive_admin';

  // List & filter state
  const [videos, setVideos] = useState<VideoUpload[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modals
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<VideoUpload | null>(null);
  const [deleteConfirmVideo, setDeleteConfirmVideo] = useState<VideoUpload | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [activeVideo, setActiveVideo] = useState<{ url: string; title: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Upload form state
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('file');
  const [selectedVideoUri, setSelectedVideoUri] = useState('');
  const [selectedVideoName, setSelectedVideoName] = useState('');
  const [selectedVideoBytes, setSelectedVideoBytes] = useState(0);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState('General');
  const [formVideoUrl, setFormVideoUrl] = useState('');
  const [formExtraInfo, setFormExtraInfo] = useState('');

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchVideos = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await getVideoUploads();
      setVideos(res.videos || []);
      setTableMissing(Boolean(res.tableMissing));
    } catch (err: any) {
      showToast(err?.message || 'Failed to load videos', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchVideos(true);
  }, [fetchVideos]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchVideos(false);
  };

  const resetUploadForm = () => {
    setUploadMode('file');
    setSelectedVideoUri('');
    setSelectedVideoName('');
    setSelectedVideoBytes(0);
    setUploadProgress(0);
    setIsUploading(false);
    setFormTitle('');
    setFormCategory('General');
    setFormVideoUrl('');
    setFormExtraInfo('');
  };

  const handlePickVideo = async (source: 'camera' | 'gallery') => {
    setShowMediaPicker(false);
    try {
      if (source === 'camera') {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert(
            tr('अनुमति आवश्यक', 'اجازت درکار ہے', 'Permission Required'),
            tr(
              'वीडियो रिकॉर्ड करने के लिए कैमरा अनुमति आवश्यक है।',
              'ویڈیو ریکارڈ کرنے کے لیے کیمرے کی اجازت درکار ہے۔',
              'Camera access is needed to record a video.'
            )
          );
          return;
        }
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['videos'],
          quality: 0.8,
          videoMaxDuration: 180,
        });
        if (!result.canceled && result.assets && result.assets.length > 0) {
          const asset = result.assets[0];
          setSelectedVideoUri(asset.uri);
          const name = asset.fileName || `video_${Date.now()}.mp4`;
          setSelectedVideoName(name);
          setSelectedVideoBytes(asset.fileSize || 0);
          if (!formTitle.trim()) {
            setFormTitle(name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '));
          }
        }
      } else {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert(
            tr('अनुमति आवश्यक', 'اجازت درکار ہے', 'Permission Required'),
            tr(
              'वीडियो चुनने के लिए मीडिया लाइब्रेरी अनुमति आवश्यक है।',
              'ویڈیو منتخب کرنے کے لیے میڈیا لائبریری کی اجازت درکار ہے۔',
              'Media library access is needed to choose a video.'
            )
          );
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['videos'],
          allowsMultipleSelection: false,
          quality: 0.8,
        });
        if (!result.canceled && result.assets && result.assets.length > 0) {
          const asset = result.assets[0];
          setSelectedVideoUri(asset.uri);
          const name = asset.fileName || `video_${Date.now()}.mp4`;
          setSelectedVideoName(name);
          setSelectedVideoBytes(asset.fileSize || 0);
          if (!formTitle.trim()) {
            setFormTitle(name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '));
          }
        }
      }
    } catch (err) {
      console.warn('Video picker error:', err);
      Alert.alert(
        tr('सूचना', 'اطلاع', 'Picker Notice'),
        tr(
          'इस डिवाइस पर वीडियो चयनकर्ता खोलने में समस्या आई।',
          'اس ڈیوائس پر ویڈیو پکر کھولنے میں مسئلہ آیا۔',
          'Unable to open video picker on this device.'
        )
      );
    }
  };

  const handleUploadSubmit = async () => {
    if (!isSuperOrExecutive) return;

    if (!formTitle.trim()) {
      Alert.alert(
        tr('शीर्षक आवश्यक है', 'عنوان درکار ہے', 'Title Required'),
        tr('कृपया वीडियो का शीर्षक दर्ज करें।', 'براہ کرم ویڈیو کا عنوان درج کریں۔', 'Please enter a video title.')
      );
      return;
    }

    if (uploadMode === 'file' && !selectedVideoUri) {
      Alert.alert(
        tr('वीडियो चुनें', 'ویڈیو منتخب کریں', 'Select Video'),
        tr('कृपया अपलोड करने के लिए एक वीडियो फ़ाइल चुनें।', 'براہ کرم اپ لوڈ کرنے کے لیے ویڈیو فائل منتخب کریں۔', 'Please choose or record a video file.')
      );
      return;
    }

    if (uploadMode === 'link') {
      const trimmedUrl = formVideoUrl.trim();
      if (!trimmedUrl || !/^https?:\/\/.+/i.test(trimmedUrl)) {
        Alert.alert(
          tr('मान्य लिंक दर्ज करें', 'درست لنک درج کریں', 'Valid Video URL Required'),
          tr(
            'कृपया http:// या https:// से शुरू होने वाला मान्य वीडियो लिंक दर्ज करें।',
            'براہ کرم http:// یا https:// سے شروع ہونے والا درست ویڈیو لنک درج کریں۔',
            'Please enter a valid video URL starting with http:// or https://.'
          )
        );
        return;
      }
    }

    if (selectedVideoBytes > 150 * 1024 * 1024) {
      Alert.alert(
        tr('फ़ाइल बहुत बड़ी है', 'فائل بہت بڑی ہے', 'File Too Large'),
        tr('अधिकतम वीडियो आकार सीमा 150MB है।', 'زیادہ سے زیادہ ویڈیو سائز 150MB ہے۔', 'Video file size exceeds 150MB limit.')
      );
      return;
    }

    setIsUploading(true);
    try {
      let finalVideoUrl = formVideoUrl.trim();
      let publicId = '';
      let duration = 0;
      let format = 'mp4';
      let bytes = selectedVideoBytes || 0;
      let thumbUrl = '';

      if (uploadMode === 'file') {
        setUploadProgress(5);
        const uploadRes = await uploadVideoAssetToCloudinary(
          selectedVideoUri,
          (pct) => setUploadProgress(pct),
          'ngo_videos'
        );
        finalVideoUrl = uploadRes.url;
        publicId = uploadRes.publicId;
        duration = uploadRes.duration || 0;
        format = uploadRes.format || 'mp4';
        bytes = uploadRes.bytes || selectedVideoBytes || 0;
        thumbUrl = uploadRes.thumbnailUrl || deriveVideoThumbnailUrl(finalVideoUrl);
      } else {
        thumbUrl = deriveVideoThumbnailUrl(finalVideoUrl);
      }

      const created = await createVideoUpload({
        title: formTitle.trim(),
        video_url: finalVideoUrl,
        video_link: finalVideoUrl,
        public_id: publicId,
        cloudinary_public_id: publicId,
        description: formExtraInfo.trim(),
        extra_info: formExtraInfo.trim(),
        category: formCategory,
        thumbnail_url: thumbUrl,
        duration,
        format,
        bytes,
        uploaded_by: activeUser?.id || '',
        uploaded_by_name: activeUser?.name || 'Admin',
        uploaded_by_role: normalizedRole,
        status: 'active',
      });

      setVideos((prev) => [created, ...prev.filter((v) => v.id !== created.id)]);
      DeviceEventEmitter.emit(VIDEO_UPDATED_EVENT);
      setIsUploadModalOpen(false);
      resetUploadForm();
      showToast(
        tr(
          'वीडियो सफलतापूर्वक अपलोड हो गया! अब यह होम स्क्रीन पर दिखाई देगा।',
          'ویڈیو کامیابی کے ساتھ اپ لوڈ ہو گئی! اب یہ ہوم اسکرین پر نظر آئے گی۔',
          'Video uploaded successfully! It is now live on the Home screen.'
        ),
        'success'
      );
    } catch (err: any) {
      console.error('Mobile video upload error:', err);
      Alert.alert(
        tr('अपलोड त्रुटि', 'اپ لوڈ میں خرابی', 'Upload Failed'),
        err?.message || 'Failed to upload video.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleOpenVideo = async (videoUrl: string, title?: string) => {
    if (!videoUrl) return;
    if (isDirectPlayableVideoUrl(videoUrl)) {
      setActiveVideo({ url: videoUrl, title: title || '' });
      return;
    }
    await openExternalVideoUrl(videoUrl);
  };

  const handleCopyOrShareLink = async (url: string, id: string) => {
    if (!url) return;
    const copied = await copyToClipboard(url);
    if (copied) {
      setCopiedId(id);
      showToast(tr('वीडियो लिंक कॉपी हो गया', 'ویڈیو لنک کاپی ہو گیا', 'Video link copied!'), 'success');
      setTimeout(() => setCopiedId(null), 2500);
      return;
    }
    try {
      await Share.share({ message: url });
    } catch {
      Alert.alert(tr('वीडियो लिंक', 'ویڈیو لنک', 'Video Link'), url);
    }
  };

  const handleEditSubmit = async () => {
    if (!editingVideo || !isSuperOrExecutive) return;
    if (!editingVideo.title.trim()) {
      Alert.alert(
        tr('शीर्षक आवश्यक है', 'عنوان درکار ہے', 'Title Required'),
        tr('कृपया वीडियो का शीर्षक दर्ज करें।', 'براہ کرم ویڈیو کا عنوان درج کریں۔', 'Please enter a video title.')
      );
      return;
    }

    setSavingEdit(true);
    try {
      const updated = await updateVideoUpload(editingVideo.id, {
        title: editingVideo.title.trim(),
        category: editingVideo.category || 'General',
        description: editingVideo.description || '',
        extra_info: editingVideo.extra_info || editingVideo.description || '',
        status: editingVideo.status || 'active',
      });

      setVideos((prev) => prev.map((v) => (v.id === editingVideo.id ? { ...v, ...updated } : v)));
      DeviceEventEmitter.emit(VIDEO_UPDATED_EVENT);
      setIsEditModalOpen(false);
      setEditingVideo(null);
      showToast(tr('वीडियो विवरण अपडेट हो गया', 'ویڈیو کی تفصیل اپ ڈیٹ ہو گئی', 'Video details updated!'), 'success');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update video details.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmVideo || !isSuperOrExecutive) return;
    setDeleting(true);
    try {
      await deleteVideoUpload(
        deleteConfirmVideo.id,
        deleteConfirmVideo.public_id || deleteConfirmVideo.cloudinary_public_id
      );
      setVideos((prev) => prev.filter((v) => v.id !== deleteConfirmVideo.id));
      DeviceEventEmitter.emit(VIDEO_UPDATED_EVENT);
      setDeleteConfirmVideo(null);
      showToast(tr('वीडियो हटा दिया गया', 'ویڈیو حذف کر دی گئی', 'Video deleted successfully'), 'success');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to delete video.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredVideos = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return videos.filter((v) => {
      const matchQuery =
        !q ||
        (v.title || '').toLowerCase().includes(q) ||
        (v.description || '').toLowerCase().includes(q) ||
        (v.category || '').toLowerCase().includes(q) ||
        (v.uploaded_by_name || '').toLowerCase().includes(q);
      const matchCat = selectedCategory === 'all' || v.category === selectedCategory;
      return matchQuery && matchCat;
    });
  }, [videos, searchQuery, selectedCategory]);

  if (!isSuperOrExecutive) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-950 items-center justify-center p-6">
        <View className="w-16 h-16 rounded-2xl bg-rose-500/15 items-center justify-center mb-4">
          <ShieldAlert color="#f43f5e" size={32} />
        </View>
        <Text className="text-lg font-extrabold text-slate-900 dark:text-white text-center">
          {tr('पहुँच प्रतिबंधित', 'رسائی محدود ہے', 'Access Restricted')}
        </Text>
        <Text className="text-xs text-slate-500 dark:text-slate-400 text-center mt-2 leading-5">
          {tr(
            'केवल सुपर एडमिन और कार्यकारी एडमिन ही वीडियो अपलोड और प्रबंधित कर सकते हैं।',
            'صرف سپر ایڈمن اور ایگزیکٹو ایڈمن ہی ویڈیوز اپ لوڈ اور منظم کر سکتے ہیں۔',
            'Only Super Admins and Executive Admins can upload and manage featured home screen videos.'
          )}
        </Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-950">
      {/* Toast Banner */}
      {toast && (
        <View
          className={`mx-4 mt-3 px-4 py-3 rounded-2xl flex-row items-center gap-2.5 shadow-lg ${
            toast.type === 'success' ? 'bg-emerald-600' : 'bg-rose-600'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 color="#ffffff" size={18} />
          ) : (
            <AlertCircle color="#ffffff" size={18} />
          )}
          <Text className="text-white text-xs font-bold flex-1">{toast.message}</Text>
          <TouchableOpacity onPress={() => setToast(null)}>
            <X color="#ffffff" size={16} />
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#f59e0b']} />}
      >
        {/* Top Admin Header Banner */}
        <View className="rounded-3xl bg-slate-900 dark:bg-slate-900 border border-slate-800 p-5 mb-4">
          <View className="flex-row items-center self-start px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 mb-3 gap-1.5">
            <Film color="#a5b4fc" size={13} />
            <Text className="text-indigo-300 text-[11px] font-bold">
              {tr('सुपर एवं कार्यकारी एडमिन पोर्टल', 'سپر اور ایگزیکٹو ایڈمن پورٹل', 'Super & Executive Admin')}
            </Text>
          </View>

          <View className="flex-row items-center gap-2.5">
            <Video color="#fbbf24" size={26} />
            <Text className="text-xl font-black text-white flex-1">
              {tr('वीडियो अपलोड प्रबंधन', 'ویڈیو اپ لوڈ کا انتظام', 'Video Upload Management')}
            </Text>
          </View>

          <Text className="text-xs text-slate-300 mt-2 leading-5">
            {tr(
              'क्लाउडिनरी पर वीडियो अपलोड करें। सक्रिय वीडियो होम स्क्रीन पर प्रदर्शित होते हैं।',
              'کلاؤڈینری پر ویڈیوز اپ لوڈ کریں۔ فعال ویڈیوز ہوم اسکرین پر دکھائی دیتی ہیں۔',
              'Upload videos to Cloudinary and save details to Supabase. Active videos are displayed on the Home screen.'
            )}
          </Text>

          <View className="flex-row gap-2.5 mt-4">
            <TouchableOpacity
              onPress={() => fetchVideos(true)}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 flex-row items-center gap-1.5"
            >
              <RefreshCw color="#ffffff" size={15} />
              <Text className="text-white text-xs font-bold">
                {tr('ताज़ा करें', 'تازہ کریں', 'Refresh')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                resetUploadForm();
                setIsUploadModalOpen(true);
              }}
              className="flex-1 px-4 py-2.5 rounded-xl bg-amber-500 flex-row items-center justify-center gap-2"
            >
              <CloudUpload color="#0f172a" size={16} />
              <Text className="text-slate-950 text-xs font-black">
                {tr('नया वीडियो अपलोड करें', 'نئی ویڈیو اپ لوڈ کریں', 'Upload Video')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Table Missing Banner */}
        {tableMissing && (
          <View className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 mb-4 flex-row items-start gap-3">
            <Database color="#f59e0b" size={20} />
            <View className="flex-1">
              <Text className="text-xs font-bold text-amber-900 dark:text-amber-200">
                {tr('"video_upload" टेबल नहीं मिली', '"video_upload" ٹیبل نہیں ملی', 'Table "video_upload" Not Found')}
              </Text>
              <Text className="text-[11px] text-amber-800 dark:text-amber-300 mt-1">
                {tr(
                  'सुपरबेस SQL एडिटर में create_video_upload_table.sql स्क्रिप्ट चलाएँ।',
                  'سپابیس SQL ایڈیٹر میں create_video_upload_table.sql چلائیں۔',
                  'Run src/data/create_video_upload_table.sql in your Supabase SQL Editor.'
                )}
              </Text>
            </View>
          </View>
        )}

        {/* KPI Cards */}
        <View className="flex-row gap-3 mb-4">
          <View className="flex-1 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <View className="flex-row items-center justify-between">
              <Text className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {tr('कुल वीडियो', 'کل ویڈیوز', 'Total Videos')}
              </Text>
              <Film color="#6366f1" size={16} />
            </View>
            <Text className="text-2xl font-black text-slate-900 dark:text-white mt-2">
              {videos.length}
            </Text>
          </View>

          <View className="flex-1 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <View className="flex-row items-center justify-between">
              <Text className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {tr('प्रशासनिक भूमिका', 'انتظامی کردار', 'Admin Access')}
              </Text>
              <Sparkles color="#a855f7" size={16} />
            </View>
            <Text className="text-xs font-black text-slate-900 dark:text-white uppercase mt-2.5">
              {normalizedRole === 'super_admin' ? 'Super Admin' : 'Executive Admin'}
            </Text>
            <Text className="text-[10px] text-emerald-500 font-bold mt-0.5">
              ✓ {tr('अधिकृत', 'مجاز', 'Upload Authorized')}
            </Text>
          </View>
        </View>

        {/* Search & Category Filter */}
        <View className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 mb-4 gap-3">
          <View className="flex-row items-center bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl px-3">
            <Search color="#94a3b8" size={16} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={tr('शीर्षक या विवरण खोजें...', 'عنوان یا تفصیل تلاش کریں...', 'Search title, category, extra info...')}
              placeholderTextColor={isDark ? '#64748b' : '#94a3b8'}
              className="flex-1 py-2.5 px-2.5 text-xs text-slate-900 dark:text-white"
            />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <TouchableOpacity
              onPress={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-xl border ${
                selectedCategory === 'all'
                  ? 'bg-emerald-600 border-emerald-600'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  selectedCategory === 'all' ? 'text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tr('सभी', 'تمام', 'All')}
              </Text>
            </TouchableOpacity>
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl border ${
                    active
                      ? 'bg-emerald-600 border-emerald-600'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      active ? 'text-white' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Videos List */}
        {loading ? (
          <View className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 items-center">
            <ActivityIndicator size="large" color="#f59e0b" />
            <Text className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-3">
              {tr('वीडियो लोड हो रहे हैं...', 'ویڈیوز لوڈ ہو رہی ہیں...', 'Loading videos...')}
            </Text>
          </View>
        ) : filteredVideos.length === 0 ? (
          <View className="p-8 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 items-center">
            <View className="w-14 h-14 rounded-2xl bg-indigo-500/15 items-center justify-center mb-3">
              <Video color="#6366f1" size={28} />
            </View>
            <Text className="text-base font-extrabold text-slate-900 dark:text-white text-center">
              {tr('कोई वीडियो नहीं मिला', 'کوئی ویڈیو نہیں ملی', 'No Videos Found')}
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400 text-center mt-1.5 leading-5">
              {searchQuery || selectedCategory !== 'all'
                ? tr('फ़िल्टर से मेल खाने वाला कोई वीडियो नहीं मिला।', 'فلٹر سے ملنے والی کوئی ویڈیو نہیں ملی۔', 'No videos match your search or category filter.')
                : tr(
                    'अभी तक कोई वीडियो अपलोड नहीं किया गया है। पहला वीडियो अपलोड करने के लिए ऊपर बटन दबाएँ।',
                    'ابھی تک کوئی ویڈیو اپ لوڈ نہیں کی گئی ہے۔ پہلی ویڈیو اپ لوڈ کرنے کے لیے اوپر بٹن دبائیں۔',
                    'No videos uploaded yet. Tap "Upload Video" above to upload your first video.'
                  )}
            </Text>
            {!searchQuery && selectedCategory === 'all' && (
              <TouchableOpacity
                onPress={() => {
                  resetUploadForm();
                  setIsUploadModalOpen(true);
                }}
                className="mt-4 px-5 py-2.5 rounded-xl bg-amber-500 flex-row items-center gap-2"
              >
                <PlusCircle color="#0f172a" size={16} />
                <Text className="text-slate-950 text-xs font-black">
                  {tr('पहला वीडियो अपलोड करें', 'پہلی ویڈیو اپ لوڈ کریں', 'Upload First Video')}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View className="gap-4">
            {filteredVideos.map((video) => {
              const videoUrl = video.video_url || video.video_link || '';
              const thumbUrl = video.thumbnail_url || video.thumbnailUrl || '';
              const hasValidThumb = /^https?:\/\/.+/i.test(thumbUrl);
              const isCopied = copiedId === video.id;
              const roleBadgeText =
                normalizeAdminVideoRole(video.uploaded_by_role || video.uploadedByRole) ===
                'super_admin'
                  ? 'Super'
                  : 'Exec';

              return (
                <View
                  key={video.id}
                  className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm"
                >
                  {/* Video Thumbnail + Play Overlay */}
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => handleOpenVideo(videoUrl, video.title)}
                    className="h-44 bg-slate-950 items-center justify-center relative"
                  >
                    {hasValidThumb ? (
                      <Image
                        source={{ uri: thumbUrl }}
                        className="absolute inset-0 w-full h-full opacity-80"
                        resizeMode="cover"
                      />
                    ) : null}

                    <View className="w-14 h-14 rounded-full bg-amber-500 items-center justify-center shadow-lg">
                      <Play color="#0f172a" size={24} fill="#0f172a" />
                    </View>

                    <View className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/75 border border-white/15">
                      <Text className="text-white text-[10px] font-bold uppercase">
                        {video.category || 'General'}
                      </Text>
                    </View>

                    {(video.duration || video.bytes) ? (
                      <View className="absolute bottom-3 right-3 px-2 py-0.5 rounded-md bg-black/80">
                        <Text className="text-white text-[10px] font-bold">
                          {video.duration ? formatDuration(video.duration) : ''}
                          {video.duration && video.bytes ? ' • ' : ''}
                          {video.bytes ? formatFileSize(video.bytes) : ''}
                        </Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>

                  {/* Body */}
                  <View className="p-4 gap-3">
                    <View>
                      <Text className="text-base font-extrabold text-slate-900 dark:text-white" numberOfLines={2}>
                        {video.title}
                      </Text>
                      {(video.description || video.extra_info) ? (
                        <Text className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-4" numberOfLines={3}>
                          {typeof video.extra_info === 'string'
                            ? video.extra_info
                            : video.description || ''}
                        </Text>
                      ) : null}
                    </View>

                    <View className="flex-row items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800">
                      <View className="flex-row items-center gap-1.5">
                        <View className="w-2 h-2 rounded-full bg-amber-400" />
                        <Text className="text-xs font-bold text-slate-700 dark:text-slate-300" numberOfLines={1}>
                          {video.uploaded_by_name || 'Admin'}
                        </Text>
                        <View className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                          <Text className="text-[9px] font-bold uppercase text-slate-500 dark:text-slate-400">
                            {roleBadgeText}
                          </Text>
                        </View>
                      </View>
                      {video.created_at ? (
                        <Text className="text-[11px] text-slate-400">
                          {new Date(video.created_at).toLocaleDateString()}
                        </Text>
                      ) : null}
                    </View>

                    {/* Actions */}
                    <View className="flex-row items-center gap-2 pt-1">
                      <TouchableOpacity
                        onPress={() => handleOpenVideo(videoUrl, video.title)}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 flex-row items-center justify-center gap-1.5"
                      >
                        <Play color={isDark ? '#818cf8' : '#4f46e5'} size={14} />
                        <Text className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          {tr('देखें', 'دیکھیں', 'Watch')}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleCopyOrShareLink(videoUrl, video.id)}
                        className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800"
                      >
                        {isCopied ? (
                          <Check color="#10b981" size={16} />
                        ) : (
                          <Copy color={isDark ? '#cbd5e1' : '#475569'} size={16} />
                        )}
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => openExternalVideoUrl(videoUrl)}
                        className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800"
                      >
                        <ExternalLink color={isDark ? '#cbd5e1' : '#475569'} size={16} />
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => {
                          setEditingVideo({ ...video });
                          setIsEditModalOpen(true);
                        }}
                        className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800"
                      >
                        <Edit2 color={isDark ? '#cbd5e1' : '#475569'} size={16} />
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => setDeleteConfirmVideo(video)}
                        className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50"
                      >
                        <Trash2 color="#ef4444" size={16} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* =================================================================== */}
      {/* MODAL 1: UPLOAD VIDEO MODAL                                         */}
      {/* =================================================================== */}
      <Modal
        visible={isUploadModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!isUploading) {
            setIsUploadModalOpen(false);
            resetUploadForm();
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          className="flex-1 bg-slate-950/75 justify-end"
        >
          <View className="bg-white dark:bg-slate-900 rounded-t-3xl max-h-[92%] border-t border-slate-200 dark:border-slate-800">
            <View className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex-row items-center justify-between">
              <View className="flex-row items-center gap-2.5 flex-1">
                <View className="w-9 h-9 rounded-xl bg-amber-500/15 items-center justify-center">
                  <CloudUpload color="#f59e0b" size={20} />
                </View>
                <View className="flex-1">
                  <Text className="text-base font-black text-slate-900 dark:text-white">
                    {tr('वीडियो अपलोड करें', 'ویڈیو اپ لوڈ کریں', 'Upload Video')}
                  </Text>
                  <Text className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tr('क्लाउडिनरी और सुपरबेस में सहेजा जाएगा', 'کلاؤڈینری اور سپابیس میں محفوظ ہوگا', 'Hosted on Cloudinary & saved to Supabase')}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                disabled={isUploading}
                onPress={() => {
                  setIsUploadModalOpen(false);
                  resetUploadForm();
                }}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"
              >
                <X color={isDark ? '#94a3b8' : '#475569'} size={18} />
              </TouchableOpacity>
            </View>

            <ScrollView
              className="px-5 py-4"
              contentContainerStyle={{ paddingBottom: Platform.OS === 'ios' ? 32 : 24, gap: 14 }}
              keyboardShouldPersistTaps="handled"
            >
              {/* Mode Toggle */}
              <View className="flex-row p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 gap-1">
                <TouchableOpacity
                  onPress={() => setUploadMode('file')}
                  className={`flex-1 py-2.5 rounded-xl items-center ${
                    uploadMode === 'file' ? 'bg-white dark:bg-slate-900' : ''
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      uploadMode === 'file'
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tr('फ़ाइल अपलोड करें', 'فائل اپ لوڈ کریں', 'Upload Video File')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setUploadMode('link')}
                  className={`flex-1 py-2.5 rounded-xl items-center ${
                    uploadMode === 'link' ? 'bg-white dark:bg-slate-900' : ''
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      uploadMode === 'link'
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tr('सीधा वीडियो लिंक', 'براہ راست ویڈیو لنک', 'Direct Video URL')}
                  </Text>
                </TouchableOpacity>
              </View>

              {uploadMode === 'file' ? (
                <View>
                  <Text className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    {tr('वीडियो चुनें या रिकॉर्ड करें *', 'ویڈیو منتخب کریں یا ریکارڈ کریں *', 'Choose or Record Video *')}
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    disabled={isUploading}
                    onPress={() => setShowMediaPicker(true)}
                    className={`p-5 rounded-2xl border-2 border-dashed items-center justify-center ${
                      selectedVideoUri
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40'
                    }`}
                  >
                    {selectedVideoUri ? (
                      <>
                        <CheckCircle2 color="#10b981" size={32} />
                        <Text className="text-sm font-bold text-slate-900 dark:text-white mt-2 text-center" numberOfLines={1}>
                          {selectedVideoName || 'Selected Video'}
                        </Text>
                        <Text className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {selectedVideoBytes ? `${formatFileSize(selectedVideoBytes)} • ` : ''}
                          {tr('बदलने के लिए टैप करें', 'تبدیل کرنے کے لیے ٹیپ کریں', 'Tap to change video')}
                        </Text>
                      </>
                    ) : (
                      <>
                        <View className="w-12 h-12 rounded-2xl bg-amber-500/15 items-center justify-center mb-2">
                          <CloudUpload color="#f59e0b" size={24} />
                        </View>
                        <Text className="text-sm font-bold text-slate-800 dark:text-slate-200 text-center">
                          {tr('गैलरी से चुनें या कैमरा से रिकॉर्ड करें', 'گیلری سے منتخب کریں یا کیمرے سے ریکارڈ کریں', 'Tap to pick or record video')}
                        </Text>
                        <Text className="text-[11px] text-slate-400 mt-1 text-center">
                          {tr('MP4, MOV, WebM (अधिकतम 150MB)', 'MP4, MOV, WebM (زیادہ سے زیادہ 150MB)', 'Supports MP4, MOV, WebM (up to 150MB)')}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              ) : (
                <View>
                  <Text className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('क्लाउडिनरी / वीडियो URL *', 'کلاؤڈینری / ویڈیو URL *', 'Cloudinary / Video URL *')}
                  </Text>
                  <TextInput
                    value={formVideoUrl}
                    onChangeText={setFormVideoUrl}
                    placeholder="https://res.cloudinary.com/demo/video/upload/sample.mp4"
                    placeholderTextColor={isDark ? '#64748b' : '#94a3b8'}
                    autoCapitalize="none"
                    keyboardType="url"
                    className="px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                </View>
              )}

              {/* Title */}
              <View>
                <Text className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('वीडियो शीर्षक *', 'ویڈیو کا عنوان *', 'Video Title *')}
                </Text>
                <TextInput
                  value={formTitle}
                  onChangeText={setFormTitle}
                  placeholder={tr('जैसे: वार्षिक राहत वितरण अभियान 2026', 'جیسے: سالانہ ریلیف مہم 2026', 'e.g. Annual Relief Distribution 2026')}
                  placeholderTextColor={isDark ? '#64748b' : '#94a3b8'}
                  className="px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </View>

              {/* Category Pills */}
              <View>
                <Text className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                  {tr('श्रेणी', 'قسم', 'Category')}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {CATEGORIES.map((cat) => {
                    const active = formCategory === cat;
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => setFormCategory(cat)}
                        className={`px-3 py-2 rounded-xl border ${
                          active
                            ? 'bg-emerald-600 border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Text
                          className={`text-xs font-bold ${
                            active ? 'text-white' : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {cat}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {/* Extra Information */}
              <View>
                <Text className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('अतिरिक्त जानकारी / विवरण', 'اضافی معلومات / تفصیل', 'Extra Information / Description')}
                </Text>
                <TextInput
                  value={formExtraInfo}
                  onChangeText={setFormExtraInfo}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  placeholder={tr(
                    'स्थान, मुख्य उद्देश्य या कोई अतिरिक्त विवरण दर्ज करें...',
                    'مقام، مقصد یا اضافی تفصیل درج کریں...',
                    'Add location, highlights, or extra details...'
                  )}
                  placeholderTextColor={isDark ? '#64748b' : '#94a3b8'}
                  className="px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white min-h-[84px]"
                />
              </View>

              {/* Upload Progress */}
              {isUploading && (
                <View className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 gap-2">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                      {tr('क्लाउडिनरी पर अपलोड हो रहा है...', 'کلاؤڈینری پر اپ لوڈ ہو رہا ہے...', 'Uploading to Cloudinary...')}
                    </Text>
                    <Text className="text-xs font-black text-indigo-700 dark:text-indigo-300">
                      {uploadProgress}%
                    </Text>
                  </View>
                  <View className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <View
                      className="h-full bg-amber-500 rounded-full"
                      style={{ width: `${Math.min(Math.max(uploadProgress, 5), 100)}%` }}
                    />
                  </View>
                </View>
              )}

              {/* Action Buttons */}
              <View className="flex-row gap-3 pt-2">
                <TouchableOpacity
                  disabled={isUploading}
                  onPress={() => {
                    setIsUploadModalOpen(false);
                    resetUploadForm();
                  }}
                  className="px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 items-center justify-center"
                >
                  <Text className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {tr('रद्द करें', 'منسوخ کریں', 'Cancel')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={isUploading}
                  onPress={handleUploadSubmit}
                  className="flex-1 py-3 rounded-xl bg-amber-500 flex-row items-center justify-center gap-2"
                  style={isUploading ? { opacity: 0.7 } : undefined}
                >
                  {isUploading ? (
                    <ActivityIndicator color="#0f172a" size="small" />
                  ) : (
                    <CloudUpload color="#0f172a" size={16} />
                  )}
                  <Text className="text-slate-950 text-xs font-black">
                    {isUploading
                      ? tr('अपलोड हो रहा है...', 'اپ لوڈ ہو رہا ہے...', 'Uploading...')
                      : tr('अपलोड करें एवं सहेजें', 'اپ لوڈ اور محفوظ کریں', 'Upload & Save')}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* =================================================================== */}
      {/* MODAL 2: VIDEO PICKER SOURCE SHEET                                  */}
      {/* =================================================================== */}
      <Modal
        visible={showMediaPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMediaPicker(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setShowMediaPicker(false)}
          className="flex-1 bg-slate-950/70 justify-end"
        >
          <View
            className="bg-white dark:bg-slate-800 rounded-t-3xl p-5"
            style={{ paddingBottom: Platform.OS === 'ios' ? 36 : 24 }}
          >
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-base font-extrabold text-slate-900 dark:text-white">
                {tr('वीडियो स्रोत चुनें', 'ویڈیو کا ذریعہ منتخب کریں', 'Select Video Source')}
              </Text>
              <TouchableOpacity
                onPress={() => setShowMediaPicker(false)}
                className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-900"
              >
                <X color={isDark ? '#94a3b8' : '#64748b'} size={18} />
              </TouchableOpacity>
            </View>

            <View className="flex-row gap-3 mb-4">
              <TouchableOpacity
                onPress={() => handlePickVideo('camera')}
                className="flex-1 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 items-center"
              >
                <View className="w-12 h-12 rounded-full bg-emerald-500/20 items-center justify-center mb-2">
                  <Camera color="#10b981" size={22} />
                </View>
                <Text className="text-xs font-bold text-slate-900 dark:text-white">
                  {tr('कैमरा से रिकॉर्ड करें', 'کیمرہ استعمال کریں', 'Record Video')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handlePickVideo('gallery')}
                className="flex-1 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 items-center"
              >
                <View className="w-12 h-12 rounded-full bg-blue-500/20 items-center justify-center mb-2">
                  <ImageIcon color="#2563eb" size={22} />
                </View>
                <Text className="text-xs font-bold text-slate-900 dark:text-white">
                  {tr('गैलरी से चुनें', 'گیلری سے منتخب کریں', 'From Gallery')}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => setShowMediaPicker(false)}
              className="py-3 rounded-xl bg-slate-100 dark:bg-slate-900 items-center"
            >
              <Text className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {tr('रद्द करें', 'منسوخ کریں', 'Cancel')}
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* =================================================================== */}
      {/* MODAL 3: EDIT VIDEO MODAL                                           */}
      {/* =================================================================== */}
      <Modal
        visible={isEditModalOpen && !!editingVideo}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!savingEdit) {
            setIsEditModalOpen(false);
            setEditingVideo(null);
          }
        }}
      >
        <View className="flex-1 bg-slate-950/75 justify-end">
          <View className="bg-white dark:bg-slate-900 rounded-t-3xl p-5 border-t border-slate-200 dark:border-slate-800">
            <View className="flex-row items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 mb-4">
              <Text className="text-base font-extrabold text-slate-900 dark:text-white">
                {tr('वीडियो विवरण संपादित करें', 'ویڈیو کی تفصیلات میں ترمیم کریں', 'Edit Video Details')}
              </Text>
              <TouchableOpacity
                disabled={savingEdit}
                onPress={() => {
                  setIsEditModalOpen(false);
                  setEditingVideo(null);
                }}
              >
                <X color={isDark ? '#94a3b8' : '#64748b'} size={20} />
              </TouchableOpacity>
            </View>

            {editingVideo && (
              <View className="gap-3.5">
                <View>
                  <Text className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('शीर्षक *', 'عنوان *', 'Title *')}
                  </Text>
                  <TextInput
                    value={editingVideo.title}
                    onChangeText={(val) => setEditingVideo({ ...editingVideo, title: val })}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                </View>

                <View>
                  <Text className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('श्रेणी', 'قسم', 'Category')}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {CATEGORIES.map((cat) => {
                      const active = (editingVideo.category || 'General') === cat;
                      return (
                        <TouchableOpacity
                          key={cat}
                          onPress={() => setEditingVideo({ ...editingVideo, category: cat })}
                          className={`px-3 py-1.5 rounded-xl border ${
                            active
                              ? 'bg-emerald-600 border-emerald-600'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Text
                            className={`text-xs font-bold ${
                              active ? 'text-white' : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {cat}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View>
                  <Text className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('अतिरिक्त जानकारी', 'اضافی معلومات', 'Extra Information / Description')}
                  </Text>
                  <TextInput
                    value={
                      typeof editingVideo.extra_info === 'string'
                        ? editingVideo.extra_info
                        : editingVideo.description || ''
                    }
                    onChangeText={(val) =>
                      setEditingVideo({
                        ...editingVideo,
                        extra_info: val,
                        description: val,
                      })
                    }
                    multiline
                    numberOfLines={3}
                    textAlignVertical="top"
                    className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white min-h-[80px]"
                  />
                </View>

                <View className="flex-row gap-3 pt-2">
                  <TouchableOpacity
                    disabled={savingEdit}
                    onPress={() => {
                      setIsEditModalOpen(false);
                      setEditingVideo(null);
                    }}
                    className="px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                  >
                    <Text className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      {tr('रद्द करें', 'منسوخ کریں', 'Cancel')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={savingEdit}
                    onPress={handleEditSubmit}
                    className="flex-1 py-3 rounded-xl bg-indigo-600 items-center justify-center"
                  >
                    {savingEdit ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text className="text-white text-xs font-bold">
                        {tr('परिवर्तन सहेजें', 'تبدیلیاں محفوظ کریں', 'Save Changes')}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* =================================================================== */}
      {/* MODAL 4: DELETE CONFIRMATION MODAL                                  */}
      {/* =================================================================== */}
      <Modal
        visible={!!deleteConfirmVideo}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteConfirmVideo(null);
        }}
      >
        <View className="flex-1 bg-black/75 justify-center items-center p-6">
          <View className="w-full max-w-[360px] rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 items-center">
            <View className="w-12 h-12 rounded-2xl bg-rose-500/15 items-center justify-center mb-3">
              <Trash2 color="#ef4444" size={24} />
            </View>
            <Text className="text-base font-extrabold text-slate-900 dark:text-white text-center">
              {tr('वीडियो हटाना चाहते हैं?', 'کیا آپ ویڈیو حذف کرنا چاہتے ہیں؟', 'Delete this video?')}
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400 text-center mt-1.5 leading-5">
              {tr(
                `क्या आप वाकई "${deleteConfirmVideo?.title || ''}" को हटाना चाहते हैं?`,
                `کیا آپ واقعی "${deleteConfirmVideo?.title || ''}" کو حذف کرنا چاہتے ہیں؟`,
                `Are you sure you want to delete "${deleteConfirmVideo?.title || ''}"?`
              )}
            </Text>

            <View className="flex-row gap-3 w-full mt-5">
              <TouchableOpacity
                disabled={deleting}
                onPress={() => setDeleteConfirmVideo(null)}
                className="flex-1 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 items-center"
              >
                <Text className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {tr('रद्द करें', 'منسوخ کریں', 'Cancel')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={deleting}
                onPress={handleConfirmDelete}
                className="flex-1 py-3 rounded-xl bg-rose-600 items-center justify-center"
              >
                {deleting ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text className="text-white text-xs font-bold">
                    {tr('हाँ, हटाएं', 'ہاں، حذف کریں', 'Yes, Delete')}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <VideoPlayerModal
        visible={Boolean(activeVideo)}
        videoUrl={activeVideo?.url || null}
        title={activeVideo?.title}
        onClose={() => setActiveVideo(null)}
      />
    </View>
  );
}
