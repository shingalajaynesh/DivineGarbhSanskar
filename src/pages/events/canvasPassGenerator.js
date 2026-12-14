import QRCode from 'qrcode';

/**
 * Divya Garbh Yatra image generators (pass, invitation story, couple frame).
 *
 * Each design is a pre-rendered background image in /public/events/divy-garbhyatra/
 * (made from the HTML sources in E:\PDF\04_Event_Projects\2026-12-19_Divy_Garbhyatra_Surat).
 * The canvas only adds what changes per couple: photo, names, QR and pass ID.
 * If you redesign a background, keep the photo/QR boxes at the coordinates below.
 */

const ASSET_DIR = '/events/divy-garbhyatra';
const NAME_FONT = '"Noto Sans Gujarati", "Inter", sans-serif';

const LAYOUTS = {
  pass: {
    bg: `${ASSET_DIR}/pass-bg.jpg`,
    width: 1080,
    height: 1920,
    photo: { shape: 'rect', x: 190, y: 470, w: 700, h: 640, r: 18 }
  },
  story: {
    bg: `${ASSET_DIR}/invitation-story-bg.jpg`,
    width: 1080,
    height: 1920,
    photo: { shape: 'circle', cx: 540, cy: 780, r: 311 },
    namePill: { cy: 1060, maxW: 640 }
  },
  frame: {
    bg: `${ASSET_DIR}/couple-frame-bg.jpg`,
    width: 1080,
    height: 1350,
    photo: { shape: 'rect', x: 100, y: 310, w: 880, h: 760, r: 22 },
    namePill: { cy: 1030, maxW: 760 }
  }
};

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = (e) => reject(e);
  img.src = src;
});

const ensureFonts = async () => {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load(`800 40px ${NAME_FONT}`, 'અ A'),
      document.fonts.load(`700 40px ${NAME_FONT}`, 'અ A')
    ]);
  } catch {
    // Falls back to system fonts
  }
};

const coupleName = (data) =>
  `${data.husbandName || ''} & ${data.wifeName || ''} ${data.surname || ''}`.replace(/\s+/g, ' ').trim();

// Draw image so it fully covers the box (like CSS object-fit: cover), focusing a bit above centre for faces.
// adjust = { zoom >= 1, offsetX / offsetY as a fraction of the box (-1..1) } from the invitation editor.
export const drawCover = (ctx, img, x, y, w, h, focusY = 0.35, adjust = null) => {
  const zoom = Math.max(1, Number(adjust?.zoom) || 1);
  const scale = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * scale;
  const dh = img.height * scale;
  let dx = x + (w - dw) / 2 + (Number(adjust?.offsetX) || 0) * w;
  let dy = y + (h - dh) * (adjust?.adjusted ? 0.5 : focusY) + (Number(adjust?.offsetY) || 0) * h;
  // Never leave an empty gap inside the box
  dx = Math.min(x, Math.max(x + w - dw, dx));
  dy = Math.min(y, Math.max(y + h - dh, dy));
  ctx.drawImage(img, dx, dy, dw, dh);
};

const clipPhotoShape = (ctx, p) => {
  ctx.beginPath();
  if (p.shape === 'circle') {
    ctx.arc(p.cx, p.cy, p.r, 0, Math.PI * 2);
  } else {
    ctx.roundRect(p.x, p.y, p.w, p.h, p.r);
  }
  ctx.clip();
};

const imageCache = new Map();
export const loadCachedImage = (src) => {
  if (!imageCache.has(src)) {
    const p = loadImage(src).catch((err) => { imageCache.delete(src); throw err; });
    imageCache.set(src, p);
  }
  return imageCache.get(src);
};

const drawCouplePhoto = async (ctx, layout, data, adjust = null) => {
  if (!data.couplePhoto) return false;
  try {
    const img = await loadCachedImage(data.couplePhoto);
    const p = layout.photo;
    const box = p.shape === 'circle'
      ? { x: p.cx - p.r, y: p.cy - p.r, w: p.r * 2, h: p.r * 2 }
      : { x: p.x, y: p.y, w: p.w, h: p.h };
    ctx.save();
    clipPhotoShape(ctx, p);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(box.x, box.y, box.w, box.h);
    drawCover(ctx, img, box.x, box.y, box.w, box.h, 0.35, adjust);
    ctx.restore();
    return true;
  } catch (err) {
    console.warn('Couple photo could not be drawn', err);
    return false;
  }
};

// Shrink font until text fits maxWidth
const fitFont = (ctx, text, weight, startSize, minSize, maxWidth) => {
  let size = startSize;
  ctx.font = `${weight} ${size}px ${NAME_FONT}`;
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${NAME_FONT}`;
  }
  return size;
};

const drawNamePill = (ctx, layout, data) => {
  const name = coupleName(data);
  if (!name || name === '&') return;
  const { cy, maxW } = layout.namePill;
  const size = fitFont(ctx, name, 800, 40, 24, maxW - 80);
  const textW = ctx.measureText(name).width;
  const w = textW + 80;
  const h = size + 34;
  const x = layout.width / 2 - w / 2;
  ctx.fillStyle = '#5D1A00';
  ctx.beginPath();
  ctx.roundRect(x, cy - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = '#F5C518';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, layout.width / 2, cy + 2);
  ctx.textBaseline = 'alphabetic';
};

const prepareCanvas = async (canvas, layout) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  canvas.width = layout.width;
  canvas.height = layout.height;
  await ensureFonts();
  const bg = await loadCachedImage(layout.bg);
  ctx.drawImage(bg, 0, 0, layout.width, layout.height);
  return ctx;
};

/**
 * Entry pass (1080x1920): couple photo, names, QR code and pass ID on the event pass background.
 */
export const generateDigitalPassCanvas = async (canvas, data) => {
  if (!canvas || !data) return;
  const layout = LAYOUTS.pass;
  const ctx = await prepareCanvas(canvas, layout);
  if (!ctx) return;

  const hasPhoto = await drawCouplePhoto(ctx, layout, data);
  if (!hasPhoto) {
    // Initials over the placeholder text
    const p = layout.photo;
    ctx.fillStyle = '#F3E9D2';
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, p.r);
    ctx.fill();
    ctx.fillStyle = '#B5852A';
    ctx.textAlign = 'center';
    ctx.font = `800 150px ${NAME_FONT}`;
    const initials = `${data.husbandName?.charAt(0) || ''}${data.wifeName?.charAt(0) || ''}`.toUpperCase();
    ctx.fillText(initials || 'CPL', p.x + p.w / 2, p.y + p.h / 2 + 50);
  }

  // Couple name under the photo
  const name = coupleName(data);
  ctx.fillStyle = '#4A1208';
  ctx.textAlign = 'center';
  fitFont(ctx, name, 800, 50, 28, 900);
  ctx.fillText(name, layout.width / 2, 1185);

  // Gate QR code
  const qrValue = (data.inquiryId || 'CPL-TEST').trim().toUpperCase();
  try {
    const qrDataUrl = await QRCode.toDataURL(qrValue, {
      margin: 0,
      width: 600,
      errorCorrectionLevel: 'M',
      color: { dark: '#1A0A0E', light: '#FFFFFF' }
    });
    const qrImg = await loadImage(qrDataUrl);
    ctx.drawImage(qrImg, 670, 1395, 300, 300);
  } catch (qrErr) {
    console.warn('QR code generation failed', qrErr);
  }

  // Pass ID
  ctx.fillStyle = '#5D1A00';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px "Courier New", monospace';
  ctx.fillText(qrValue, 820, 1792);
};

/**
 * Personalised invitation: variant 'story' (1080x1920, round photo) or 'frame' (1080x1350, white frame post).
 */
export const generateInvitationCanvas = async (canvas, data, variant = 'story') => {
  if (!canvas || !data) return;
  const layout = LAYOUTS[variant] || LAYOUTS.story;
  const ctx = await prepareCanvas(canvas, layout);
  if (!ctx) return;
  await drawCouplePhoto(ctx, layout, data, data.invite || null);
  drawNamePill(ctx, layout, data);
};

// Photo window of each invitation design, in canvas pixels (used by the drag-to-move editor)
export const getInvitationPhotoBox = (variant = 'story') => {
  const layout = LAYOUTS[variant] || LAYOUTS.story;
  const p = layout.photo;
  const box = p.shape === 'circle'
    ? { x: p.cx - p.r, y: p.cy - p.r, w: p.r * 2, h: p.r * 2 }
    : { x: p.x, y: p.y, w: p.w, h: p.h };
  return { ...box, shape: p.shape, width: layout.width, height: layout.height };
};

/**
 * Renders to an offscreen canvas and starts a PNG download.
 */
export const downloadCanvasImage = async (render, data, fileName) => {
  const canvas = document.createElement('canvas');
  await render(canvas, data);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Image export failed');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = fileName;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
