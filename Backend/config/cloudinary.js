import { v2 as cloudinary } from 'cloudinary';
import fs from 'fs';
import path from 'path';
import config from './config.js';

export const isConfigured = Boolean(
  config.cloudinary.cloudName &&
  config.cloudinary.apiKey &&
  config.cloudinary.apiSecret &&
  !config.cloudinary.cloudName.includes('placeholder') &&
  !config.cloudinary.apiKey.includes('placeholder')
);

if (isConfigured) {
  cloudinary.config({
    cloud_name: config.cloudinary.cloudName,
    api_key: config.cloudinary.apiKey,
    api_secret: config.cloudinary.apiSecret,
    secure: true
  });
  console.log('[CLOUDINARY] Configured with cloud:', config.cloudinary.cloudName);
} else {
  console.log('[CLOUDINARY] Credentials not provided or placeholder detected. Operating in Local Resilient Fallback Mode.');
}

/**
 * Upload an evidence file to Cloudinary, or return a local asset reference if Cloudinary is not configured.
 * @param {string} localFilePath Absolute path to image/video on disk
 * @param {object} options Additional Cloudinary upload options (tags, folder, public_id)
 * @returns {Promise<{ url: string, secure_url: string, public_id: string, provider: 'cloudinary' | 'local' }>}
 */
export async function uploadEvidence(fileSource, options = {}) {
  const isDataUri = typeof fileSource === 'string' && fileSource.startsWith('data:');
  if (!isDataUri && !fs.existsSync(fileSource)) {
    throw new Error(`File to upload not found: ${fileSource}`);
  }

  if (isConfigured) {
    try {
      const uploadResult = await cloudinary.uploader.upload(fileSource, {
        folder: config.cloudinary.folder,
        resource_type: 'auto',
        ...options
      });
      return {
        url: uploadResult.url,
        secure_url: uploadResult.secure_url,
        public_id: uploadResult.public_id,
        resource_type: uploadResult.resource_type,
        bytes: uploadResult.bytes,
        provider: 'cloudinary'
      };
    } catch (err) {
      console.warn('[CLOUDINARY] Upload failed, falling back to local asset reference:', err.message);
    }
  }

  // Local fallback: generate local static URL reference
  const filename = isDataUri ? `data_${Date.now()}.jpg` : path.basename(fileSource);
  return {
    url: `/api/evidence/file/${filename}`,
    secure_url: `/api/evidence/file/${filename}`,
    public_id: `local_${filename}`,
    resource_type: 'image',
    bytes: isDataUri ? fileSource.length : fs.statSync(fileSource).size,
    provider: 'local'
  };
}

export { cloudinary };

export default {
  cloudinary,
  isConfigured,
  uploadEvidence
};
