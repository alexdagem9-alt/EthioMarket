const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');
const ApiError = require('../utils/ApiError');

const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');
const PRODUCTS_DIR = path.join(UPLOADS_ROOT, 'products');
fs.mkdirSync(PRODUCTS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 6 },
});

function detectImageExt(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return '.webp';
  return null;
}

function saveProductImages(files) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Select at least one image', [{ field: 'images', code: 'REQUIRED' }]);
  }
  const validated = files.map((f) => {
    const ext = detectImageExt(f.buffer);
    if (!ext) {
      throw new ApiError(422, 'INVALID_IMAGE', 'Only JPEG, PNG, or WebP images up to 5 MB are allowed');
    }
    return { f, ext };
  });
  return validated.map(({ f, ext }) => {
    const name = `${crypto.randomUUID()}${ext}`;
    fs.writeFileSync(path.join(PRODUCTS_DIR, name), f.buffer);
    return { url: `/api/uploads/products/${name}`, size: f.size };
  });
}

module.exports = { UPLOADS_ROOT, upload, saveProductImages };
