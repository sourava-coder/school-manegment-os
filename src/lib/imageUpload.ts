const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

export async function compressImageFile(
  file: File,
  options: { maxDimension: number; quality: number; maxDataUrlLength: number },
): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Select a PNG, JPG, or WebP image.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Image is too large. Choose a file under 10 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const loadedImage = new Image();
    loadedImage.onload = () => resolve(loadedImage);
    loadedImage.onerror = () => reject(new Error('The selected image could not be decoded.'));
    loadedImage.src = rawDataUrl;
  });

  const scale = Math.min(1, options.maxDimension / Math.max(image.width || 1, image.height || 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Image compression is not available in this browser.');
  }

  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const compressed = canvas.toDataURL('image/jpeg', options.quality);
  if (compressed.length > options.maxDataUrlLength) {
    throw new Error('Compressed image is still too large. Choose a smaller image.');
  }
  return compressed;
}
