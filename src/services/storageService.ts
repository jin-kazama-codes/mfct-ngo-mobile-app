import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://tyiecstaywsocmqsabhg.supabase.co';
const STORAGE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_STORAGE_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  '';
const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://faeem-charitable-trust.vercel.app';
const BUCKET_NAME = 'IMAGES';

export type StorageFolder = 'users' | 'receipts' | 'kyc' | 'campaigns' | 'gallery' | 'communities';

/**
 * Uploads a local image (file:///...) directly to Supabase Storage bucket 'IMAGES'.
 * Returns the public HTTPS URL identical to the website format.
 */
export async function uploadImageToSupabase(
  localUri: string | null | undefined,
  folder: StorageFolder = 'users'
): Promise<string> {
  if (!localUri || typeof localUri !== 'string') {
    return '';
  }

  const trimmed = localUri.trim();
  // If already an HTTP(S) URL or base64 data URL, no need to re-upload
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:')
  ) {
    return trimmed;
  }

  try {
    // Determine file extension and MIME type
    const cleanPath = trimmed.split('?')[0];
    const extMatch = cleanPath.match(/\.([a-zA-Z0-9]+)$/);
    let ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    if (ext === 'jpeg') ext = 'jpg';

    let mimeType = 'image/jpeg';
    if (ext === 'png') mimeType = 'image/png';
    else if (ext === 'webp') mimeType = 'image/webp';
    else if (ext === 'pdf') mimeType = 'application/pdf';

    const filename = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${BUCKET_NAME}/${filename}`;

    const headers: Record<string, string> = {
      apikey: STORAGE_KEY,
      Authorization: `Bearer ${STORAGE_KEY}`,
      'Content-Type': mimeType,
      'x-upsert': 'true',
    };

    // Primary: Native binary upload using Expo FileSystem
    const result = await FileSystem.uploadAsync(uploadUrl, trimmed, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers,
    });

    if (result.status === 200 || result.status === 201) {
      const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_NAME}/${filename}`;
      return publicUrl;
    }

    console.warn(`[Storage] Binary upload returned status ${result.status}: ${result.body}`);

    // Fallback: Read as base64 and upload via REST
    const base64Data = await FileSystem.readAsStringAsync(trimmed, {
      encoding: FileSystem.EncodingType.Base64,
    });

    // Convert base64 string to Uint8Array for raw upload
    const byteCharacters = atob(base64Data);
    const byteNumbers = new Uint8Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }

    const fallbackRes = await fetch(uploadUrl, {
      method: 'POST',
      headers,
      body: byteNumbers,
    });

    if (fallbackRes.ok) {
      return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_NAME}/${filename}`;
    }

    console.error('[Storage] Fallback upload failed with status:', fallbackRes.status);
    return `data:${mimeType};base64,${base64Data}`;
  } catch (err: any) {
    console.error('[Storage] Upload exception for URI:', localUri, err?.message || err);
    try {
      const base64Data = await FileSystem.readAsStringAsync(trimmed, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return `data:image/jpeg;base64,${base64Data}`;
    } catch {
      return trimmed;
    }
  }
}

/**
 * Upload multiple local URIs concurrently.
 */
export async function uploadMultipleImagesToSupabase(
  uris: string[],
  folder: StorageFolder = 'campaigns'
): Promise<string[]> {
  if (!Array.isArray(uris) || uris.length === 0) return [];
  return Promise.all(uris.map((u) => uploadImageToSupabase(u, folder)));
}

function guessVideoMimeType(uri: string): string {
  const clean = uri.split('?')[0].toLowerCase();
  if (clean.endsWith('.mov')) return 'video/quicktime';
  if (clean.endsWith('.webm')) return 'video/webm';
  if (clean.endsWith('.mkv')) return 'video/x-matroska';
  if (clean.endsWith('.ogg') || clean.endsWith('.ogv')) return 'video/ogg';
  return 'video/mp4';
}

export interface CloudinaryVideoUploadResult {
  url: string;
  publicId: string;
  duration?: number;
  format?: string;
  bytes?: number;
  thumbnailUrl?: string;
}

function buildCloudinaryThumb(secureUrl: string): string {
  if (!secureUrl) return '';
  if (
    secureUrl.includes('res.cloudinary.com') &&
    /\.[^/.?]+(\?.*)?$/i.test(secureUrl)
  ) {
    return secureUrl.replace(/\.[^/.?]+(\?.*)?$/i, '.jpg');
  }
  return '';
}

/**
 * Uploads a local video file directly to Cloudinary using a server-signed signature
 * from `${API_BASE_URL}/api/videos/sign` and returns full Cloudinary video metadata.
 */
export async function uploadVideoAssetToCloudinary(
  localUri: string | null | undefined,
  onProgress?: (percent: number) => void,
  folder: string = 'ngo_videos'
): Promise<CloudinaryVideoUploadResult> {
  if (!localUri || typeof localUri !== 'string' || !localUri.trim()) {
    throw new Error('Please choose a valid video file.');
  }

  const trimmed = localUri.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return {
      url: trimmed,
      publicId: '',
      thumbnailUrl: buildCloudinaryThumb(trimmed),
    };
  }

  const signEndpoint = `${API_BASE_URL.replace(/\/+$/, '')}/api/videos/sign?folder=${encodeURIComponent(folder)}`;
  const signRes = await fetch(signEndpoint);
  const signJson = await signRes.json().catch(() => null);

  if (!signRes.ok || !signJson?.success || !signJson?.data) {
    throw new Error(
      signJson?.error ||
        `Unable to initialize video upload at ${signEndpoint} (HTTP ${signRes.status}).`
    );
  }

  const { timestamp, signature, apiKey, cloudName, folder: signedFolder } = signJson.data;
  const uploadUrl = `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`;

  const toResult = (parsed: Record<string, any>): CloudinaryVideoUploadResult => ({
    url: String(parsed.secure_url),
    publicId: String(parsed.public_id || ''),
    duration: Number(parsed.duration) || 0,
    format: String(parsed.format || 'mp4'),
    bytes: Number(parsed.bytes) || 0,
    thumbnailUrl: buildCloudinaryThumb(String(parsed.secure_url)),
  });

  if (Platform.OS === 'web') {
    const blob = await fetch(trimmed).then((r) => r.blob());
    const formData = new FormData();
    formData.append('file', blob, `video_${Date.now()}.mp4`);
    formData.append('api_key', String(apiKey));
    formData.append('timestamp', String(timestamp));
    formData.append('signature', String(signature));
    formData.append('folder', String(signedFolder));

    return new Promise<CloudinaryVideoUploadResult>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300 && parsed?.secure_url) {
            return resolve(toResult(parsed));
          }
          reject(new Error(parsed?.error?.message || `Video upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Video upload failed (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during video upload.'));
      xhr.open('POST', uploadUrl, true);
      xhr.send(formData);
    });
  }

  const task = FileSystem.createUploadTask(
    uploadUrl,
    trimmed,
    {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'file',
      mimeType: guessVideoMimeType(trimmed),
      parameters: {
        api_key: String(apiKey),
        timestamp: String(timestamp),
        signature: String(signature),
        folder: String(signedFolder),
      },
    },
    ({ totalBytesSent, totalBytesExpectedToSend }) => {
      if (onProgress && totalBytesExpectedToSend > 0) {
        onProgress(Math.round((totalBytesSent / totalBytesExpectedToSend) * 100));
      }
    }
  );

  const result = await task.uploadAsync();
  if (!result) {
    throw new Error('Video upload was cancelled.');
  }

  let parsed: Record<string, any> | null = null;
  try {
    parsed = JSON.parse(result.body);
  } catch {
    parsed = null;
  }

  if (result.status >= 200 && result.status < 300 && parsed?.secure_url) {
    return toResult(parsed);
  }

  throw new Error(
    parsed?.error?.message || `Cloudinary video upload failed with HTTP ${result.status}`
  );
}

/**
 * Uploads a local video file directly to Cloudinary using a server-signed signature
 * from `${API_BASE_URL}/api/videos/sign` and returns the secure HTTPS video URL.
 */
export async function uploadVideoToCloudinary(
  localUri: string | null | undefined,
  onProgress?: (percent: number) => void,
  folder: string = 'ngo_campaigns'
): Promise<string> {
  if (!localUri || typeof localUri !== 'string' || !localUri.trim()) {
    return '';
  }
  const res = await uploadVideoAssetToCloudinary(localUri, onProgress, folder);
  return res.url;
}
