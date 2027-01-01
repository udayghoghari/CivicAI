const sharp = require('sharp');
const { maxPixels } = require('../../../shared/photoPolicy.json');

// Re-encoding strips EXIF (including GPS), embedded thumbnails and trailing data.
async function cleanPhoto(input, declaredType) {
  const image = sharp(input, { limitInputPixels: maxPixels, failOn: 'warning' });
  const { format, pages } = await image.metadata();
  const ext = { jpeg: 'jpg', png: 'png', webp: 'webp' }[format];
  if (!ext || pages > 1 || (declaredType && declaredType !== 'image/' + format))
    throw new Error('Unsupported photo');
  const data = await image.rotate()
    .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
    .toFormat(format, { quality: 90 }).toBuffer();
  return { data, ext };
}

module.exports = { cleanPhoto };
