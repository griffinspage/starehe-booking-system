// utils/signatureImage.js  (browser only)
// Turns a photo/scan of a handwritten signature — or a drawing from the
// signature pad — into a clean, transparent PNG suitable for documents:
//   1. optionally removes the paper background (near-white → transparent)
//   2. trims empty space around the ink
//   3. scales to at most 600×240 and pads slightly
// The server re-validates the result (PNG, size, dimensions).
//
// prepareStampImage does the same for an office stamp (rubber-stamp photo or
// a digital stamp): it keeps the stamp's colour and shape and fits it in a
// 400×400 square instead of a signature strip.

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const WORK_MAX = 1600; // longest side while processing
const OUT_MAX_W = 600;
const OUT_MAX_H = 240;
const PAD = 10;

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file could not be read as an image.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not prepare the signature image.'))), 'image/png');
  });
}

/**
 * @param {Blob} file
 * @param {{ removeBackground?: boolean }} options
 * @returns {Promise<{ blob: Blob, previewUrl: string, coverage: number }>}
 *   coverage — share of the original image the signature occupies; a high
 *   value usually means the photo should be cropped closer.
 */
export async function prepareSignatureImage(file, { removeBackground = true } = {}) {
  return prepareImage(file, {
    removeBackground,
    maxW: OUT_MAX_W,
    maxH: OUT_MAX_H,
    emptyMessage: "We couldn't find a signature in that image. Sign in dark ink on plain white paper and try again.",
  });
}

/** Same as prepareSignatureImage, for a stamp (keeps colour, fits 400×400). */
export async function prepareStampImage(file, { removeBackground = true } = {}) {
  return prepareImage(file, {
    removeBackground,
    maxW: 400,
    maxH: 400,
    // Stamp ink is often red, purple or light blue: only clear true paper.
    high: 232,
    low: 190,
    emptyMessage: "We couldn't find a stamp in that image. Stamp on plain white paper, photograph it in good light and try again.",
  });
}

async function prepareImage(file, { removeBackground, maxW, maxH, high = 215, low = 150, emptyMessage }) {
  if (!file) throw new Error('Choose an image first.');
  if (file.type && !ACCEPTED_TYPES.includes(file.type)) {
    throw new Error('Use a PNG, JPG or WebP image.');
  }
  if (file.size > MAX_INPUT_BYTES) throw new Error('That image is too large (maximum 8 MB).');

  const img = await loadImage(file);
  const scale = Math.min(1, WORK_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;

  if (removeBackground) {
    // Paper → transparent, with a soft edge so pen strokes stay smooth.
    const HIGH = high; // at/above: background
    const LOW = low; // at/below: full ink
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      if (lum >= HIGH) px[i + 3] = 0;
      else if (lum > LOW) px[i + 3] = Math.round(px[i + 3] * ((HIGH - lum) / (HIGH - LOW)));
    }
    ctx.putImageData(image, 0, 0);
  }

  // Bounding box of visible ink
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (px[(y * w + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < 0) {
    throw new Error(emptyMessage);
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const coverage = (cropW * cropH) / (w * h);

  const fit = Math.min(1, (maxW - PAD * 2) / cropW, (maxH - PAD * 2) / cropH);
  const outW = Math.round(cropW * fit) + PAD * 2;
  const outH = Math.round(cropH * fit) + PAD * 2;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const octx = out.getContext('2d');
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(work, minX, minY, cropW, cropH, PAD, PAD, outW - PAD * 2, outH - PAD * 2);

  const blob = await canvasToBlob(out);
  return { blob, previewUrl: URL.createObjectURL(blob), coverage };
}
