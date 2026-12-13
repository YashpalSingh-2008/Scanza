import { getSupabaseClient } from '../lib/supabase';
import { formatBackendError, type BackendResult } from './serviceUtils';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/svg+xml',
]);

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB per object bucket limit

const UNSAFE_SVG_PATTERN = /<script[\s>]|<foreignObject[\s>]|on[a-z]+\s*=|javascript:/i;

export const storageService = {
  async uploadRestaurantMedia(input: {
    restaurantId: string;
    folder: 'logo' | 'cover' | 'menu';
    file: File;
  }): Promise<BackendResult<{ publicUrl: string; path: string }>> {
    if (!ALLOWED_IMAGE_TYPES.has(input.file.type)) {
      return {
        ok: false,
        error: 'Unsupported image format. Please upload a JPEG, PNG, WebP, or SVG image.',
      };
    }

    if (input.file.size > MAX_FILE_BYTES) {
      return {
        ok: false,
        error: 'File exceeds the 5 MB upload limit. Please compress or resize the image.',
      };
    }

    if (input.file.type === 'image/svg+xml') {
      try {
        const svgText = await input.file.text();
        if (UNSAFE_SVG_PATTERN.test(svgText)) {
          return {
            ok: false,
            error: 'Uploaded SVG contains unsafe scripting or embedded objects and was rejected.',
          };
        }
      } catch {
        return { ok: false, error: 'Unable to validate SVG file contents.' };
      }
    }

    try {
      const client = getSupabaseClient();
      const ext = input.file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const safePath = `${input.restaurantId}/${input.folder}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}.${ext}`;

      const { error: uploadErr } = await client.storage
        .from('scanza-media')
        .upload(safePath, input.file, {
          cacheControl: '3600',
          upsert: false,
          contentType: input.file.type,
        });

      if (uploadErr) {
        return {
          ok: false,
          error: formatBackendError(
            uploadErr,
            'Storage upload failed. Ensure Storage bucket policies are active.'
          ),
        };
      }

      // Register upload in authoritative DB storage quota ledger (rollback file if quota exceeded)
      const { error: quotaErr } = await client.rpc('register_restaurant_storage_upload', {
        p_restaurant_id: input.restaurantId,
        p_object_path: safePath,
        p_mime_type: input.file.type,
        p_size_bytes: input.file.size,
        p_bucket_id: 'scanza-media',
      });

      if (quotaErr) {
        await client.storage.from('scanza-media').remove([safePath]);
        return {
          ok: false,
          error: formatBackendError(
            quotaErr,
            'Storage quota exceeded for your current plan. Upgrade or add +2 GB Storage.'
          ),
        };
      }

      const { data: urlData } = client.storage.from('scanza-media').getPublicUrl(safePath);
      if (!urlData?.publicUrl) {
        return { ok: false, error: 'Upload succeeded but no public URL was returned.' };
      }

      return {
        ok: true,
        data: {
          publicUrl: urlData.publicUrl,
          path: safePath,
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Failed to upload image to Supabase Storage.'),
      };
    }
  },
};
