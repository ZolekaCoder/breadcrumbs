import { readMeta } from './meta';
import type { Photo } from './types';

export async function loadPhoto(file: File): Promise<Photo> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  const meta = readMeta(file);
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('unreadable');
  }
  return { url, width: img.naturalWidth, height: img.naturalHeight, name: file.name, file, meta: await meta };
}

import { fitForModel } from './fit';
export { fitForModel };

export async function photoForModel(photo: Photo) {
  const img = new Image();
  img.src = photo.url;
  await img.decode();
  const { w, h } = fitForModel(photo.width, photo.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const data = canvas.toDataURL('image/jpeg', 0.88).split(',')[1];
  return { image: data, mediaType: 'image/jpeg', width: w, height: h };
}
