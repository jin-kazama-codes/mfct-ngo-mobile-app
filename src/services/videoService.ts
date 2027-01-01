import { supabase, SUPABASE_SCHEMA } from '../lib/supabase';
import { VideoUpload } from '../types';

export type { VideoUpload };

const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://faeem-charitable-trust.vercel.app'
).replace(/\/+$/, '');

const CANDIDATE_TABLES = ['video_upload', 'video_uploads', 'video upload'];
const SCHEMAS_TO_TRY = [SUPABASE_SCHEMA];
const READ_SCHEMAS_TO_TRY =
  SUPABASE_SCHEMA === 'public' ? ['public', 'dev'] : [SUPABASE_SCHEMA, 'public'];

function isTableNotFoundError(error: any): boolean {
  if (!error) return false;
  const msg = String(error.message || '');
  return (
    (msg.includes('schema cache') && msg.includes('table')) ||
    (msg.includes('relation') && msg.includes('does not exist')) ||
    error.code === 'PGRST106' ||
    error.code === 'PGRST205' ||
    error.code === '42P01'
  );
}

export function deriveVideoThumbnailUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (
    trimmed.includes('res.cloudinary.com') &&
    /\.(mp4|mov|webm|mkv|avi|m4v)(\?.*)?$/i.test(trimmed)
  ) {
    return trimmed.replace(/\.(mp4|mov|webm|mkv|avi|m4v)(\?.*)?$/i, '.jpg');
  }
  return '';
}

export function mapVideoRow(row: Record<string, any>): VideoUpload {
  return {
    id: String(row.id || ''),
    title: row.title || '',
    video_url: row.video_url || row.video_link || row.videoUrl || '',
    video_link: row.video_link || row.video_url || '',
    videoUrl: row.video_url || row.video_link || '',
    videoLink: row.video_link || row.video_url || '',
    public_id: row.public_id || row.cloudinary_public_id || '',
    cloudinary_public_id: row.cloudinary_public_id || row.public_id || '',
    description: row.description || row.extra_info || '',
    extra_info: row.extra_info || row.description || '',
    category: row.category || 'General',
    thumbnail_url: row.thumbnail_url || row.thumbnailUrl || '',
    thumbnailUrl: row.thumbnail_url || row.thumbnailUrl || '',
    duration: Number(row.duration) || 0,
    format: row.format || 'mp4',
    bytes: Number(row.bytes) || 0,
    uploaded_by: row.uploaded_by || row.uploadedBy || '',
    uploadedBy: row.uploaded_by || row.uploadedBy || '',
    uploaded_by_name: row.uploaded_by_name || row.uploadedByName || '',
    uploadedByName: row.uploaded_by_name || row.uploadedByName || '',
    uploaded_by_role: row.uploaded_by_role || row.uploadedByRole || '',
    uploadedByRole: row.uploaded_by_role || row.uploadedByRole || '',
    status: row.status || 'active',
    created_at: row.created_at || row.createdAt || '',
    createdAt: row.created_at || row.createdAt || '',
    updated_at: row.updated_at || row.updatedAt || '',
    updatedAt: row.updated_at || row.updatedAt || '',
  };
}

export function normalizeAdminVideoRole(
  role?: string | null
): 'super_admin' | 'executive_admin' | '' {
  const raw = String(role || '')
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '_');
  if (!raw) return '';
  if (raw === 'super_admin' || raw === 'superadmin' || raw.includes('super')) {
    return 'super_admin';
  }
  if (
    raw === 'executive_admin' ||
    raw === 'executiveadmin' ||
    raw.includes('executive')
  ) {
    return 'executive_admin';
  }
  return '';
}

export function filterHomeVideos(videos: VideoUpload[]): VideoUpload[] {
  return (videos || []).filter((video) => {
    const videoUrl = (
      video.video_url ||
      video.video_link ||
      video.videoUrl ||
      video.videoLink ||
      ''
    ).trim();
    if (!videoUrl) return false;

    const status = String(video.status || 'active').toLowerCase().trim();
    if (status !== 'active') return false;

    return normalizeAdminVideoRole(video.uploaded_by_role || video.uploadedByRole) !== '';
  });
}

function getSchemaClient(schema: string) {
  return schema === 'public' ? supabase.schema('public') : supabase.schema(schema);
}

/**
 * Fetch all uploaded videos from Supabase (with backend API fallback).
 */
export async function getVideoUploads(category?: string): Promise<{
  videos: VideoUpload[];
  tableMissing?: boolean;
  message?: string;
  ok: boolean;
}> {
  let primaryError: any = null;
  let foundEmptyValidTable = false;

  for (const schema of READ_SCHEMAS_TO_TRY) {
    const client = getSchemaClient(schema);
    for (const table of CANDIDATE_TABLES) {
      try {
        let query = client
          .from(table)
          .select('*')
          .order('created_at', { ascending: false });

        if (category && category !== 'all' && category !== 'All') {
          query = query.eq('category', category);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          if (data.length > 0) {
            return {
              videos: data.map(mapVideoRow),
              ok: true,
            };
          }
          foundEmptyValidTable = true;
          continue;
        }

        if (error) {
          primaryError = error;
        }
      } catch (err: any) {
        primaryError = err;
      }
    }
  }

  // Fallback to backend Next.js API if direct Supabase read failed or returned empty
  try {
    const queryStr =
      category && category !== 'all' && category !== 'All'
        ? `?category=${encodeURIComponent(category)}`
        : '';
    const res = await fetch(`${API_BASE_URL}/api/videos${queryStr}`);
    if (res.ok) {
      const json = await res.json();
      if (json?.success !== false) {
        const mapped = (json.data || []).map(mapVideoRow);
        if (mapped.length > 0 || !foundEmptyValidTable) {
          return {
            videos: mapped,
            tableMissing: Boolean(json.tableMissing),
            message: json.message,
            ok: true,
          };
        }
      }
    }
  } catch (apiErr) {
    console.warn('getVideoUploads API fallback warning:', apiErr);
  }

  if (foundEmptyValidTable) {
    return {
      videos: [],
      ok: true,
    };
  }

  if (primaryError && isTableNotFoundError(primaryError)) {
    return {
      videos: [],
      tableMissing: true,
      message: "Table 'video_upload' not found in Supabase.",
      ok: true,
    };
  }

  return {
    videos: [],
    message: primaryError?.message || 'Failed to fetch videos',
    ok: false,
  };
}

/**
 * Save new video metadata to Supabase (with backend API fallback).
 */
export async function createVideoUpload(video: Partial<VideoUpload>): Promise<VideoUpload> {
  const actualVideoUrl = String(
    video.video_url || video.videoUrl || video.video_link || video.videoLink || ''
  ).trim();
  const title = String(video.title || '').trim();

  if (!title || !actualVideoUrl) {
    throw new Error('Video title and video URL are required.');
  }

  const descriptionText =
    video.description ||
    (typeof video.extra_info === 'string' ? video.extra_info : '') ||
    '';

  const payload: Record<string, any> = {
    id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    video_url: actualVideoUrl,
    video_link: actualVideoUrl,
    public_id: video.public_id || video.cloudinary_public_id || '',
    cloudinary_public_id: video.cloudinary_public_id || video.public_id || '',
    description: descriptionText,
    extra_info: video.extra_info || descriptionText,
    category: video.category || 'General',
    thumbnail_url:
      video.thumbnail_url || video.thumbnailUrl || deriveVideoThumbnailUrl(actualVideoUrl),
    duration: Number(video.duration) || 0,
    format: video.format || 'mp4',
    bytes: Number(video.bytes) || 0,
    uploaded_by: video.uploaded_by || video.uploadedBy || '',
    uploaded_by_name: video.uploaded_by_name || video.uploadedByName || 'Admin',
    uploaded_by_role:
      normalizeAdminVideoRole(video.uploaded_by_role || video.uploadedByRole) ||
      'super_admin',
    status: video.status || 'active',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  let lastError: any = null;

  for (const schema of SCHEMAS_TO_TRY) {
    const client = getSchemaClient(schema);
    for (const table of CANDIDATE_TABLES) {
      try {
        const { data, error } = await client
          .from(table)
          .insert(payload)
          .select()
          .single();

        if (!error && data) {
          return mapVideoRow(data);
        }

        if (error) {
          lastError = error;
          if (!isTableNotFoundError(error)) {
            const minimalPayload = {
              id: payload.id,
              title: payload.title,
              video_url: payload.video_url,
              description: payload.description,
              extra_info: payload.extra_info,
              category: payload.category,
              thumbnail_url: payload.thumbnail_url,
              uploaded_by: payload.uploaded_by,
              uploaded_by_name: payload.uploaded_by_name,
              uploaded_by_role: payload.uploaded_by_role,
              status: payload.status,
            };
            const retryRes = await client
              .from(table)
              .insert(minimalPayload)
              .select()
              .single();
            if (!retryRes.error && retryRes.data) {
              return mapVideoRow(retryRes.data);
            }
          }
        }
      } catch (err: any) {
        lastError = err;
      }
    }
  }

  // Fallback to backend Next.js API
  try {
    const res = await fetch(`${API_BASE_URL}/api/videos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json?.data) {
      return mapVideoRow(json.data);
    }
    if (json?.error) {
      throw new Error(json.error);
    }
  } catch (apiErr: any) {
    if (apiErr?.message) lastError = apiErr;
  }

  throw new Error(lastError?.message || 'Failed to save video metadata.');
}

/**
 * Update video metadata in Supabase (with backend API fallback).
 */
export async function updateVideoUpload(
  id: string,
  updates: Partial<VideoUpload>
): Promise<VideoUpload> {
  const payload = {
    title: updates.title,
    category: updates.category,
    description: updates.description,
    extra_info: updates.extra_info,
    status: updates.status,
    updated_at: new Date().toISOString(),
  };

  let lastError: any = null;

  for (const schema of SCHEMAS_TO_TRY) {
    const client = getSchemaClient(schema);
    for (const table of CANDIDATE_TABLES) {
      try {
        const { data, error } = await client
          .from(table)
          .update(payload)
          .eq('id', id)
          .select()
          .single();

        if (!error && data) {
          return mapVideoRow(data);
        }
        if (error) lastError = error;
      } catch (err: any) {
        lastError = err;
      }
    }
  }

  try {
    const res = await fetch(`${API_BASE_URL}/api/videos`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...payload }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json?.data) {
      return mapVideoRow(json.data);
    }
    if (json?.error) throw new Error(json.error);
  } catch (apiErr: any) {
    if (apiErr?.message) lastError = apiErr;
  }

  throw new Error(lastError?.message || 'Failed to update video record.');
}

/**
 * Delete a video record from Supabase and clean up Cloudinary asset when applicable.
 */
export async function deleteVideoUpload(id: string, publicId?: string): Promise<void> {
  let deleted = false;
  let lastError: any = null;

  for (const schema of SCHEMAS_TO_TRY) {
    const client = getSchemaClient(schema);
    for (const table of CANDIDATE_TABLES) {
      try {
        const { error } = await client.from(table).delete().eq('id', id);
        if (!error) {
          deleted = true;
          break;
        }
        lastError = error;
      } catch (err: any) {
        lastError = err;
      }
    }
    if (deleted) break;
  }

  // Trigger backend API for Cloudinary asset deletion / fallback DB deletion & ISR revalidation
  try {
    const query = new URLSearchParams({ id });
    if (publicId) query.set('public_id', publicId);
    const res = await fetch(`${API_BASE_URL}/api/videos?${query.toString()}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      deleted = true;
    }
  } catch (apiErr) {
    console.warn('deleteVideoUpload backend cleanup warning:', apiErr);
  }

  if (!deleted && lastError) {
    throw new Error(lastError?.message || 'Failed to delete video');
  }
}
