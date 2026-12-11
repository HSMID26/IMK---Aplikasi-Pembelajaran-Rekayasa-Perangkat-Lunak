import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { env } from '../config/env.js';

const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const MAX_FILE_SIZE_BYTES = env.MAX_IDENTITY_DOC_SIZE_MB * 1024 * 1024;

// Pastikan direktori penyimpanan privat tersedia (di luar folder public)
fs.mkdirSync(env.PRIVATE_UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(env.PRIVATE_UPLOAD_DIR, { recursive: true });
    cb(null, env.PRIVATE_UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
    // Nama file acak penuh (UUID), tidak pernah memakai nama asli user
    cb(null, `id_doc_${crypto.randomUUID()}${safeExt}`);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
    const err = new Error('Dokumen identitas harus berformat PDF, JPG, atau PNG yang valid.');
    err.status = 400;
    return cb(err, false);
  }
  cb(null, true);
}

const multerUpload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
});

/**
 * Validasi magic bytes (file signature) untuk mencegah malicious file upload / MIME spoofing
 */
function hasValidMagicBytes(filePath, mimeType) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(8);
    const bytesRead = fs.readSync(fd, buffer, 0, 8, 0);
    if (bytesRead < 4) return false;

    if (mimeType === 'application/pdf') {
      // %PDF-
      return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    }
    if (mimeType === 'image/jpeg') {
      // FF D8 FF
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (mimeType === 'image/png') {
      // 89 50 4E 47 0D 0A 1A 0A
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

export function safeUnlinkFile(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup error
  }
}

/**
 * Middleware upload dokumen identitas privat Mentor dengan validasi MIME, ekstensi, ukuran, dan magic bytes
 */
export function uploadIdentityDocument(req, res, next) {
  multerUpload.single('identity_document')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          status: 'error',
          message: `Ukuran dokumen identitas maksimal ${env.MAX_IDENTITY_DOC_SIZE_MB} MB.`,
          errors: { identity_document: [`Ukuran file melebihi batas ${env.MAX_IDENTITY_DOC_SIZE_MB} MB`] },
        });
      }
      return res.status(err.status || 400).json({
        success: false,
        status: 'error',
        message: err.message || 'Gagal mengunggah dokumen identitas.',
        errors: { identity_document: [err.message || 'Dokumen tidak valid'] },
      });
    }

    if (!req.file) {
      return next();
    }

    // Cek magic bytes setelah file masuk disk
    if (!hasValidMagicBytes(req.file.path, req.file.mimetype)) {
      safeUnlinkFile(req.file.path);
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Isi dokumen identitas tidak valid atau tidak sesuai format file yang diizinkan.',
        errors: { identity_document: ['Signature file tidak valid (potensi file berbahaya)'] },
      });
    }

    next();
  });
}

export function getPrivateDocumentFullPath(filename) {
  // Path traversal protection: hanya izinkan basename murni
  const safeName = path.basename(String(filename || ''));
  const resolved = path.resolve(env.PRIVATE_UPLOAD_DIR, safeName);
  if (!resolved.startsWith(path.resolve(env.PRIVATE_UPLOAD_DIR))) {
    return null;
  }
  return resolved;
}
