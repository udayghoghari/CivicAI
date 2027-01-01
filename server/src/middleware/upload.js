const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { cleanPhoto } = require('../services/photos');
const { randomBytes } = require('node:crypto');
const { photoHash } = require('../services/community');
const { types, maxBytes } = require('../../../shared/photoPolicy.json');

const uploadDir = path.join(__dirname, '../../uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxBytes, files: 1, fields: 40, fieldSize: 32768 },
  fileFilter: (_req, file, cb) =>
    cb(null, types.includes(file.mimetype)),
});

async function preparePhoto(file) {
  const clean = await cleanPhoto(file.buffer, file.mimetype);
  delete file.buffer;
  file.filename = Date.now() + '-' + randomBytes(16).toString('hex') + '.' + clean.ext;
  file.path = path.join(uploadDir, file.filename);
  await fs.promises.writeFile(file.path, clean.data, { flag: 'wx' });
  return photoHash(file.path);
}

async function discardPhoto(file) {
  await fs.promises.unlink(file.path).catch(() => {});
}

module.exports = { upload, preparePhoto, discardPhoto, uploadDir };
