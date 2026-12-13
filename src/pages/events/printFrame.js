/**
 * Print photo frame (same model as Ek Duje Ke Liye's Frame Review):
 * the couple photo is drawn first, then the frame PNG (transparent window + event caption) on top.
 *
 * Frame source: E:\PDF\04_Event_Projects\2026-12-19_Divy_Garbhyatra_Surat (paper border + small round Divine logo, bottom-middle).
 * Photo window = 8% inset on every side. Offsets are stored in 768x1024 reference pixels.
 */

export const PRINT_FRAME_URL = '/events/divy-garbhyatra/print-frame.png';
export const PRINT_WIDTH = 1536;
export const PRINT_HEIGHT = 2048;
const REF_WIDTH = 768;
const REF_HEIGHT = 1024;

const imageCache = new Map();

export const loadImageCached = (src) => {
  if (!src) return Promise.reject(new Error('No image'));
  if (imageCache.has(src)) return imageCache.get(src);
  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageCache.delete(src);
      reject(new Error(`Image failed: ${src}`));
    };
    img.src = src;
  });
  imageCache.set(src, promise);
  return promise;
};

export const forgetCachedImage = (src) => imageCache.delete(src);

export const normaliseFrame = (frame = {}) => ({
  zoom: Number.isFinite(frame.zoom) ? frame.zoom : 1,
  offsetX: Number.isFinite(frame.offsetX) ? frame.offsetX : 0,
  offsetY: Number.isFinite(frame.offsetY) ? frame.offsetY : 0,
  rotate: Number.isFinite(frame.rotate) ? frame.rotate : 0
});

/**
 * Draws one framed photo. width/height can be any 3:4 size (preview or full print).
 */
export const drawFramedPhoto = (ctx, width, height, coupleImg, frameImg, opts = {}) => {
  const { zoom, offsetX, offsetY, rotate } = normaliseFrame(opts);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const boxX = width * 0.08;
  const boxY = height * 0.08;
  const boxW = width * 0.84;
  const boxH = height * 0.84;

  const rotation = ((rotate % 360) + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;

  if (coupleImg && coupleImg.width > 0) {
    const visW = sideways ? coupleImg.height : coupleImg.width;
    const visH = sideways ? coupleImg.width : coupleImg.height;
    // cover the window, then apply zoom
    const cover = Math.max(boxW / visW, boxH / visH) * zoom;
    const drawW = visW * cover;
    const drawH = visH * cover;
    const centerX = boxX + boxW / 2 + offsetX * (width / REF_WIDTH);
    const centerY = boxY + boxH / 2 + offsetY * (height / REF_HEIGHT);

    ctx.save();
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxW, boxH);
    ctx.clip();
    ctx.translate(centerX, centerY);
    if (rotation) ctx.rotate((rotation * Math.PI) / 180);
    const imgW = sideways ? drawH : drawW;
    const imgH = sideways ? drawW : drawH;
    ctx.drawImage(coupleImg, -imgW / 2, -imgH / 2, imgW, imgH);
    ctx.restore();
  } else {
    ctx.fillStyle = '#F3ECE0';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.fillStyle = '#9A7B4F';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(width * 0.04)}px "Noto Sans Gujarati", "Inter", sans-serif`;
    ctx.fillText('ફોટો બાકી (Photo Pending)', width / 2, height * 0.42);
  }

  if (frameImg) ctx.drawImage(frameImg, 0, 0, width, height);

  // Inquiry ID on the paper border, for sorting printed photos
  if (opts.inquiryId) {
    ctx.fillStyle = '#7A1A05';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.max(10, Math.round(width * 0.016))}px "Inter", sans-serif`;
    ctx.fillText(opts.inquiryId, width / 2, height * 0.968);
  }
};

/**
 * Full print-size framed photo as a Blob.
 */
export const renderFramedPhotoBlob = async (photoUrl, frameOpts, format = 'jpeg') => {
  const [frameImg, coupleImg] = await Promise.all([
    loadImageCached(PRINT_FRAME_URL),
    photoUrl ? loadImageCached(photoUrl).catch(() => null) : Promise.resolve(null)
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = PRINT_WIDTH;
  canvas.height = PRINT_HEIGHT;
  drawFramedPhoto(canvas.getContext('2d'), PRINT_WIDTH, PRINT_HEIGHT, coupleImg, frameImg, frameOpts);
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.95));
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('Canvas export failed');
  return { blob, hadPhoto: Boolean(coupleImg) };
};

export const triggerDownload = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};
