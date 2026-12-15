/* global Buffer, __dirname */
const fs = require('fs');
const path = require('path');

const LOCAL_ASSETS_DIR = path.join(__dirname, 'data', 'jersey_assets');
const MAX_ASSET_BYTES = 3 * 1024 * 1024; // 3 MB upload limit

const ALLOWED_MIME_MAP = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

let bucketEnsured = false;

function getSupabaseStorageConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const serviceKey = String(
    process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  ).trim();
  const bucket = String(process.env.SUPABASE_JERSEY_BUCKET || 'innings-jersey-assets').trim();
  if (!url || !serviceKey || typeof fetch !== 'function') return null;
  return { url, serviceKey, bucket };
}

function sanitizeSegment(raw, fallback = 'item') {
  const clean = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean || fallback;
}

function parseImagePayload(dataUrl) {
  const raw = String(dataUrl || '').trim();
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(raw);
  if (!match) {
    return { error: 'Only PNG, JPEG, or WebP base64 image uploads are supported.' };
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = ALLOWED_MIME_MAP[mimeType];
  if (!ext) {
    return { error: 'Unsupported image format.' };
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > MAX_ASSET_BYTES) {
    return { error: `Image exceeds the ${Math.round(MAX_ASSET_BYTES / (1024 * 1024))} MB upload limit.` };
  }
  return { mimeType, ext, buffer };
}

async function ensureSupabaseBucket(cfg) {
  if (bucketEnsured) return true;
  try {
    const res = await fetch(`${cfg.url}/storage/v1/bucket`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.serviceKey}`,
        apikey: cfg.serviceKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: cfg.bucket,
        name: cfg.bucket,
        public: true,
        file_size_limit: MAX_ASSET_BYTES,
        allowed_mime_types: ['image/png', 'image/jpeg', 'image/webp'],
      }),
    });
    if (res.ok || res.status === 409) {
      bucketEnsured = true;
      return true;
    }
  } catch {
    // non-fatal, fallback to local storage
  }
  return false;
}

/**
 * Stores a validated PNG/JPEG/WebP image either in Supabase Storage under a user-scoped
 * path or in the local server asset directory. Never stores raw binaries in DB rows.
 */
async function uploadJerseyAsset({ userId, designId = 'draft', assetKind = 'artwork', dataUrl, rawBuffer, mimeType = 'image/png' }) {
  const safeUser = sanitizeSegment(userId, 'anonymous');
  const safeDesign = sanitizeSegment(designId, 'draft');
  const safeKind = sanitizeSegment(assetKind, 'asset');

  let finalBuffer = rawBuffer;
  let finalMime = mimeType;
  let ext = ALLOWED_MIME_MAP[mimeType] || 'png';

  if (!finalBuffer) {
    const parsed = parseImagePayload(dataUrl);
    if (parsed.error) return { success: false, error: parsed.error };
    finalBuffer = parsed.buffer;
    finalMime = parsed.mimeType;
    ext = parsed.ext;
  }

  if (finalBuffer.length > MAX_ASSET_BYTES) {
    return { success: false, error: 'Image size exceeds 3 MB limit.' };
  }

  const fileName = `${safeKind}-${Date.now()}.${ext}`;
  const objectPath = `${safeUser}/${safeDesign}/${fileName}`;
  const supa = getSupabaseStorageConfig();

  if (supa) {
    await ensureSupabaseBucket(supa);
    try {
      const uploadRes = await fetch(`${supa.url}/storage/v1/object/${supa.bucket}/${objectPath}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${supa.serviceKey}`,
          apikey: supa.serviceKey,
          'Content-Type': finalMime,
          'x-upsert': 'true',
        },
        body: finalBuffer,
      });

      if (uploadRes.ok) {
        const publicUrl = `${supa.url}/storage/v1/object/public/${supa.bucket}/${objectPath}`;
        return {
          success: true,
          storage: 'supabase',
          objectPath,
          url: publicUrl,
          sizeBytes: finalBuffer.length,
        };
      }
    } catch {
      // fall through to local asset storage
    }
  }

  // Local file storage fallback
  const userDir = path.join(LOCAL_ASSETS_DIR, safeUser);
  if (!fs.existsSync(userDir)) {
    fs.mkdirSync(userDir, { recursive: true });
  }
  const localFileName = `${safeDesign}-${fileName}`;
  const targetPath = path.join(userDir, localFileName);
  fs.writeFileSync(targetPath, finalBuffer);

  return {
    success: true,
    storage: 'local',
    objectPath: `${safeUser}/${localFileName}`,
    url: `/api/jersey-studio/assets/${safeUser}/${localFileName}`,
    sizeBytes: finalBuffer.length,
  };
}

function resolveLocalAssetPath(userId, fileName) {
  const safeUser = sanitizeSegment(userId, '');
  const safeFile = path.basename(String(fileName || ''));
  if (!safeUser || !safeFile) return null;
  const fullPath = path.join(LOCAL_ASSETS_DIR, safeUser, safeFile);
  if (!fullPath.startsWith(LOCAL_ASSETS_DIR)) return null;
  if (!fs.existsSync(fullPath)) return null;
  return fullPath;
}

async function deleteUserDesignAssets(userId, urls = []) {
  const safeUser = sanitizeSegment(userId, '');
  if (!safeUser) return;
  const supa = getSupabaseStorageConfig();

  for (const rawUrl of urls) {
    const urlStr = String(rawUrl || '');
    if (!urlStr) continue;

    if (urlStr.includes('/api/jersey-studio/assets/')) {
      const parts = urlStr.split('/api/jersey-studio/assets/')[1]?.split('/');
      if (parts && parts.length === 2 && parts[0] === safeUser) {
        const localPath = resolveLocalAssetPath(parts[0], parts[1]);
        if (localPath) {
          try {
            fs.unlinkSync(localPath);
          } catch {
            // ignore unlink errors
          }
        }
      }
    } else if (supa && urlStr.includes(`/storage/v1/object/public/${supa.bucket}/${safeUser}/`)) {
      const objectPath = urlStr.split(`/storage/v1/object/public/${supa.bucket}/`)[1];
      if (objectPath) {
        try {
          await fetch(`${supa.url}/storage/v1/object/${supa.bucket}/${objectPath}`, {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${supa.serviceKey}`,
              apikey: supa.serviceKey,
            },
          });
        } catch {
          // non-fatal
        }
      }
    }
  }
}

module.exports = {
  MAX_ASSET_BYTES,
  uploadJerseyAsset,
  resolveLocalAssetPath,
  deleteUserDesignAssets,
};
