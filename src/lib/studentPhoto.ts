export async function compressStudentPhoto(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Please select a PNG, JPG, or WebP image.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Photo is too large. Maximum size is 8 MB.');
  }

  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not process this photo.'));
    img.src = source;
  });

  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 512 / image.width, 512 / image.height);
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Photo processing is unavailable in this browser.');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toBlob
    ? await new Promise<string>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (!blob) {
            reject(new Error('Could not compress the photo.'));
            return;
          }
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Could not prepare the photo.'));
          reader.readAsDataURL(blob);
        }, 'image/jpeg', 0.86);
      })
    : canvas.toDataURL('image/jpeg', 0.86);
}

export async function positionStudentPhoto(
  source: string,
  offsetX = 0,
  offsetY = 0,
): Promise<string> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not process this photo.'));
    img.src = source;
  });
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Photo crop is unavailable in this browser.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const scale = Math.min(size / image.width, size / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  const x = (size - width) / 2 + offsetX * 2;
  const y = (size - height) / 2 + offsetY * 2;
  ctx.drawImage(image, x, y, width, height);

  return canvas.toBlob
    ? await new Promise<string>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error('Could not prepare the cropped photo.'));
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Could not encode the cropped photo.'));
          reader.readAsDataURL(blob);
        }, 'image/jpeg', 0.86);
      })
    : canvas.toDataURL('image/jpeg', 0.86);
}
