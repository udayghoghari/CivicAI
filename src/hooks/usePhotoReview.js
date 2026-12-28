import { useEffect, useRef, useState } from 'react';
import { request } from '../api';

export function usePhotoReview(language, setError) {
  const [image, setImage] = useState(null);
  const [ready, setReady] = useState(false);
  const [preview, setPreview] = useState('');
  const cameraInput = useRef(null);
  const [imageCategory, setImageCategory] = useState(null);
  const [imageVerification, setImageVerification] = useState(null);
  const [checkingImage, setCheckingImage] = useState(false);
  const [photoDraft, setPhotoDraft] = useState(null);
  const imageCheckSequence = useRef(0);
  const [hash, setHash] = useState('');
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );

  function clearPhoto() {
    imageCheckSequence.current++;
    setReady(false);
    setImage(null);
    setPreview('');
    setPhotoDraft(null);
    setHash('');
    setImageCategory(null);
    setImageVerification(null);
    setCheckingImage(false);
    setError('');
  }

  const chooseFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    clearPhoto();
    if (file.size > 10 * 1024 * 1024 || !file.size ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG or WEBP photo up to 10 MB.');
      return;
    }
    setImage(file);
    setPreview(URL.createObjectURL(file));
  };
  const analyzeImage = async () => {
    if (!image || checkingImage) return;
    const sequence = ++imageCheckSequence.current;
    setPhotoDraft(null);
    setError('');
    setImageVerification(null);
    setImageCategory(null);
    setCheckingImage(true);
    const data = new FormData();
    data.append('image', image);
    data.append('language', language);
    try {
      const result = await request('/complaints/verify-image', { method: 'POST', body: data });
      if (sequence === imageCheckSequence.current) {
        setImageVerification(result.imageVerification);
        setImageCategory(result.imageCategory);
        setPhotoDraft({ language, text: result.draft || '' });
        setHash(result.hash || '');
      }
    } catch (e) {
      if (sequence === imageCheckSequence.current) {
        setError(e.message);
        setHash('');
        setImageVerification({ status: 'not_checked', aiGeneratedScore: null });
        setImageCategory(null);
      }
    } finally {
      if (sequence === imageCheckSequence.current) setCheckingImage(false);
    }
  };
  function openPicker(camera) {
    const input = cameraInput.current;
    if (!input) return;
    if (camera) input.setAttribute('capture', 'environment');
    else input.removeAttribute('capture');
    input.click();
  }

  return {
    image, preview, ready, setReady, cameraInput, hash, checkingImage, chooseFile, analyzeImage,
    imageCategory, setImageCategory, imageVerification, setImageVerification,
    photoDraft, setPhotoDraft, openPicker, clearPhoto,
    onInvalid: () => setError('Choose a JPG, PNG or WEBP photo up to 10 MB.'),
  };
}
