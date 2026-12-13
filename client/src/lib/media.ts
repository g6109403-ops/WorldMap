/** Crée une miniature JPEG (côté navigateur) pour accélérer l'affichage des galeries. */
export async function makeThumbnail(file: File, maxSide = 640): Promise<Blob | null> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return null;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 300 * 1024) {
      bitmap.close();
      return null; // déjà petite : inutile
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82));
  } catch {
    return null; // format non décodable par le navigateur (ex. HEIC) : l'original sera affiché
  }
}

export interface PhotoMeta {
  lat?: number;
  lng?: number;
  date?: string;
}

/** Lit la position GPS et la date de prise de vue (EXIF) d'une photo. */
export async function readPhotoMeta(file: File): Promise<PhotoMeta> {
  if (!file.type.startsWith('image/')) return {};
  try {
    const exifr = (await import('exifr')).default;
    const data = await exifr.parse(file, { gps: true, pick: ['DateTimeOriginal', 'CreateDate', 'latitude', 'longitude'] });
    if (!data) return {};
    const meta: PhotoMeta = {};
    if (Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
      meta.lat = +data.latitude.toFixed(6);
      meta.lng = +data.longitude.toFixed(6);
    }
    const d: Date | undefined = data.DateTimeOriginal ?? data.CreateDate;
    if (d instanceof Date && !Number.isNaN(d.getTime())) {
      meta.date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return meta;
  } catch {
    return {};
  }
}

export const ACCEPT_MEDIA = 'image/*,video/*';
