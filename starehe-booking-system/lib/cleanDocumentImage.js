// lib/cleanDocumentImage.js
// Browser-only helpers that turn a phone photo of a paper form into a clean
// header picture: straighten, crop, even out shadows and paper tint so the
// paper becomes white, keep ink and logo colours, and trim the margins.
// Everything runs on the patron's device; only the cleaned header is uploaded.

const MAX_SOURCE_SIDE = 2400;
const MAX_OUTPUT_WIDTH = 1800;
const MAX_UPLOAD_BYTES = 1.8 * 1024 * 1024;

function canvasOf(width, height) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

/** Loads a picture file into a canvas (respecting phone rotation), downsized. */
export async function loadImageFile(file) {
  // Some phones leave the type empty; decoding below rejects non-pictures.
  if (!file || (file.type && !/^image\//.test(file.type))) throw new Error('not-an-image');
  let source;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    source = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('unreadable'));
      };
      img.src = url;
    });
  }
  const w = source.width;
  const h = source.height;
  if (!w || !h) throw new Error('unreadable');
  const scale = Math.min(1, MAX_SOURCE_SIDE / Math.max(w, h));
  const canvas = canvasOf(w * scale, h * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close?.();
  return canvas;
}

/**
 * Rotates the whole picture by `rotate` degrees (to straighten it), then
 * keeps the part between the given edges (fractions 0–1 of the picture).
 */
export function cropRotate(src, { top = 0, bottom = 1, left = 0, right = 1, rotate = 0 }) {
  let base = src;
  if (rotate) {
    base = canvasOf(src.width, src.height);
    const ctx = base.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, base.width, base.height);
    ctx.translate(base.width / 2, base.height / 2);
    ctx.rotate((rotate * Math.PI) / 180);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
  }
  const x = Math.floor(base.width * Math.min(left, right));
  const y = Math.floor(base.height * Math.min(top, bottom));
  const w = Math.max(8, Math.floor(base.width * Math.abs(right - left)));
  const h = Math.max(8, Math.floor(base.height * Math.abs(bottom - top)));
  const out = canvasOf(w, h);
  out.getContext('2d').drawImage(base, x, y, w, h, 0, 0, w, h);
  return out;
}

/**
 * Evens out lighting: estimates the paper colour across the picture (the
 * brightest values in small blocks, smoothed), divides it out so the paper
 * becomes white, then lifts near-white to pure white and deepens the ink.
 * mode 'colour' keeps logo colours; 'bw' gives crisp black on white.
 */
export function cleanCanvas(src, { mode = 'colour' } = {}) {
  const w = src.width;
  const h = src.height;
  const ctx = src.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h);
  const px = img.data;

  // 1. Paper colour per block (brightest pixels win: ink is darker than paper)
  const block = Math.max(8, Math.round(Math.min(w, h) / 30));
  const bw = Math.ceil(w / block);
  const bh = Math.ceil(h / block);
  const bg = new Float32Array(bw * bh * 3);
  for (let by = 0; by < bh; by += 1) {
    for (let bx = 0; bx < bw; bx += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      const x1 = Math.min(w, (bx + 1) * block);
      const y1 = Math.min(h, (by + 1) * block);
      for (let y = by * block; y < y1; y += 2) {
        for (let x = bx * block; x < x1; x += 2) {
          const i = (y * w + x) * 4;
          if (px[i] > r) r = px[i];
          if (px[i + 1] > g) g = px[i + 1];
          if (px[i + 2] > b) b = px[i + 2];
        }
      }
      const k = (by * bw + bx) * 3;
      bg[k] = r;
      bg[k + 1] = g;
      bg[k + 2] = b;
    }
  }

  // 2. Smooth the paper estimate (two 3×3 box passes) so logos and big
  //    dark areas don't punch holes in it.
  for (let pass = 0; pass < 2; pass += 1) {
    const copy = bg.slice();
    for (let by = 0; by < bh; by += 1) {
      for (let bx = 0; bx < bw; bx += 1) {
        for (let c = 0; c < 3; c += 1) {
          let sum = 0;
          let n = 0;
          let max = 0;
          for (let dy = -1; dy <= 1; dy += 1) {
            for (let dx = -1; dx <= 1; dx += 1) {
              const yy = by + dy;
              const xx = bx + dx;
              if (yy < 0 || xx < 0 || yy >= bh || xx >= bw) continue;
              const v = copy[(yy * bw + xx) * 3 + c];
              sum += v;
              n += 1;
              if (v > max) max = v;
            }
          }
          // lean towards the brighter neighbours (paper), not the average
          bg[(by * bw + bx) * 3 + c] = Math.max(sum / n, max * 0.92);
        }
      }
    }
  }

  // 3. Divide out the paper colour (bilinear between blocks).
  const norm = new Float32Array(w * h * 3);
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y += 1) {
    const fy = Math.min(bh - 1, Math.max(0, y / block - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(bh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x += 1) {
      const fx = Math.min(bw - 1, Math.max(0, x / block - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(bw - 1, x0 + 1);
      const tx = fx - x0;
      const i = (y * w + x) * 4;
      const k = (y * w + x) * 3;
      for (let c = 0; c < 3; c += 1) {
        const a = bg[(y0 * bw + x0) * 3 + c];
        const b = bg[(y0 * bw + x1) * 3 + c];
        const d = bg[(y1 * bw + x0) * 3 + c];
        const e = bg[(y1 * bw + x1) * 3 + c];
        const paper = Math.max(60, (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty);
        norm[k + c] = Math.min(255, (px[i + c] / paper) * 255);
      }
      const lum = 0.299 * norm[k] + 0.587 * norm[k + 1] + 0.114 * norm[k + 2];
      hist[Math.min(255, Math.max(0, Math.round(lum)))] += 1;
    }
  }

  // 4. Levels that adapt to this photo: the darkest ink becomes black and
  //    the usual paper tone becomes white, so faint print gets crisp.
  const total = w * h;
  const percentile = (q) => {
    let seen = 0;
    for (let v = 0; v < 256; v += 1) {
      seen += hist[v];
      if (seen >= total * q) return v;
    }
    return 255;
  };
  const white = Math.min(248, Math.max(200, percentile(0.5) - 10));
  const black = Math.min(white - 60, Math.max(0, percentile(0.01)));
  const span = white - black;

  for (let p = 0; p < total; p += 1) {
    const i = p * 4;
    const k = p * 3;
    const out = [0, 0, 0];
    for (let c = 0; c < 3; c += 1) {
      const v = Math.min(1, Math.max(0, (norm[k + c] - black) / span));
      out[c] = Math.pow(v, 1.25) * 255; // slightly deeper mid-tones
    }
    if (mode === 'bw') {
      const lum = 0.299 * out[0] + 0.587 * out[1] + 0.114 * out[2];
      const v = lum > 190 ? 255 : lum < 120 ? 0 : ((lum - 120) / 70) * 255;
      px[i] = px[i + 1] = px[i + 2] = v;
    } else {
      // near-grey and very light → paper white; keep real colour
      const max = Math.max(out[0], out[1], out[2]);
      const min = Math.min(out[0], out[1], out[2]);
      if (min > 228 && max - min < 30) {
        px[i] = px[i + 1] = px[i + 2] = 255;
      } else {
        px[i] = out[0];
        px[i + 1] = out[1];
        px[i + 2] = out[2];
      }
    }
    px[i + 3] = 255;
  }

  const result = canvasOf(w, h);
  result.getContext('2d').putImageData(img, 0, 0);
  return result;
}

/** Cuts away white margins (ignoring specks), keeping a little padding. */
export function trimWhite(src, pad = 14) {
  const w = src.width;
  const h = src.height;
  const px = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const dark = (i) => px[i] < 200 || px[i + 1] < 200 || px[i + 2] < 200;
  const rowMin = Math.max(2, Math.round(w * 0.004));
  const colMin = Math.max(2, Math.round(h * 0.01));
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < h; y += 1) {
    let n = 0;
    for (let x = 0; x < w; x += 1) if (dark((y * w + x) * 4)) n += 1;
    if (n >= rowMin) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  if (top < 0) return src;
  let left = -1;
  let right = -1;
  for (let x = 0; x < w; x += 1) {
    let n = 0;
    for (let y = top; y <= bottom; y += 1) if (dark((y * w + x) * 4)) n += 1;
    if (n >= colMin) {
      if (left < 0) left = x;
      right = x;
    }
  }
  if (left < 0) return src;
  const x0 = Math.max(0, left - pad);
  const y0 = Math.max(0, top - pad);
  const x1 = Math.min(w, right + pad + 1);
  const y1 = Math.min(h, bottom + pad + 1);
  const out = canvasOf(x1 - x0, y1 - y0);
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
  return out;
}

function scaled(src, factor) {
  const out = canvasOf(src.width * factor, src.height * factor);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, out.width, out.height);
  return out;
}

const toBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), type, quality));

/** Full pipeline for the header: crop → clean → trim. Returns a canvas. */
export function makeCleanHeader(src, crop, { mode = 'colour' } = {}) {
  let c = cropRotate(src, crop);
  if (c.width > MAX_OUTPUT_WIDTH) c = scaled(c, MAX_OUTPUT_WIDTH / c.width);
  return trimWhite(cleanCanvas(c, { mode }));
}

/** PNG for upload, shrunk until it fits the size limit. */
export async function headerPngBlob(canvas) {
  let c = canvas;
  for (let i = 0; i < 6; i += 1) {
    const blob = await toBlob(c, 'image/png');
    if (blob.size <= MAX_UPLOAD_BYTES) return blob;
    c = scaled(c, 0.8);
  }
  throw new Error('too-large');
}

/** A smaller JPEG of the whole (straightened) photo for automatic reading. */
export async function photoJpegForReading(src, rotate = 0) {
  let c = rotate ? cropRotate(src, { rotate }) : src;
  const longest = Math.max(c.width, c.height);
  if (longest > 1600) c = scaled(c, 1600 / longest);
  return toBlob(c, 'image/jpeg', 0.85);
}
