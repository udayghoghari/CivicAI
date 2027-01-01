import { useLanguage } from '../Language';
import { Icon } from '../ComplaintUI';
import { acceptedPhotos } from '../photoPolicy';

export function PhotoPicker({ photo }) {
  const { t } = useLanguage();
  const { image, preview, cameraInput, chooseFile, openPicker, analyzeImage,
    checkingImage, imageVerification, imageCategory, clearPhoto } = photo;
  return (
    <>
      <div className="upload-label" role="group" aria-label={t('Required photo')}>
        {t('Add one photo')} <strong className="required-star">*</strong>{' '}
        <small>{t('(Required · JPG, PNG, WEBP · Up to 10 MB)')}</small>
        <div className="photo-chooser">
          <div className={`upload-area ${preview ? 'has-image' : ''}`}>
            {preview ? (
              <>
                <img key={preview} src={preview} onLoad={() => photo.setReady(true)} onError={() => {
                  clearPhoto();
                  photo.onInvalid();
                }} alt={t('Issue attachment preview')} />
                <span className="upload-cover">
                  <Icon name="image" size={16} /> {image.name} · {(image.size / 1048576).toFixed(2)} MB
                </span>
              </>
            ) : (
              <>
                <span className="upload-icon">
                  <Icon name="camera" size={20} />
                </span>
                <b>{t('Photo required')}</b>
                <small>{t('Take a photo or choose a saved image to continue.')}</small>
              </>
            )}
          </div>
          <input
            hidden
            ref={cameraInput}
            className="photo-input-hidden"
            type="file"
            accept={acceptedPhotos}
            onChange={chooseFile}
          />
          <div className="photo-actions">
            <button type="button" className="outline-button" onClick={() => openPicker(true)}>
              <Icon name="camera" size={15} /> {t('Take a photo')}
            </button>
            <button type="button" className="outline-button" onClick={() => openPicker(false)}>
              <Icon name="image" size={15} /> {t('Choose from device')}
            </button>
            {image && (
              <button type="button" className="remove-photo" onClick={clearPhoto}>
                {t('Remove photo')}
              </button>
            )}
          </div>
        </div>
      </div>
      {image && <button
        type="button"
        className="outline-button ai-review-button"
        onClick={analyzeImage}
        aria-busy={checkingImage}
        disabled={!photo.ready || checkingImage}
      >
        <Icon name="image" size={15} />
        {checkingImage
          ? t('Analyzing photo…')
          : imageVerification || imageCategory
            ? t('Analyze photo again')
            : t('Analyze photo')}
      </button>}
    </>
  );
}
