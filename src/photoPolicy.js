import policy from '../shared/photoPolicy.json';

export const acceptedPhotos = policy.types.join(',');
export const photoError = 'Choose a JPG, PNG or WEBP photo up to 10 MB.';

export function validPhoto(file) {
  return file.size > 0 && file.size <= policy.maxBytes && policy.types.includes(file.type);
}
