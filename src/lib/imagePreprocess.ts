/**
 * Pure client-side HTML5 Canvas image preprocessing and OCR text cleanup utilities.
 * Runs 100% locally in the browser with zero external API calls or server image storage.
 */

export type OcrPreprocessMode = 'auto' | 'binary' | 'sparse' | 'original';

export interface PreprocessedResult {
  dataUrl: string;
  width: number;
  height: number;
  appliedSteps: string[];
  looksBlank: boolean;
  wasInverted: boolean;
  isBlurry: boolean;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image file.'));
    img.src = src;
  });
}

/**
 * Estimates whether the background is dark-mode using the median luminance of
 * the outer border strip, avoiding being fooled by bright chat bubbles or photos.
 */
function computeBorderMedianLuminance(gray: Uint8Array, width: number, height: number): number {
  const border = Math.max(2, Math.min(12, Math.floor(Math.min(width, height) * 0.04)));
  const samples: number[] = [];
  const stepX = Math.max(1, Math.floor(width / 80));
  const stepY = Math.max(1, Math.floor(height / 80));

  for (let y = 0; y < height; y += stepY) {
    const inTopBottom = y < border || y >= height - border;
    for (let x = 0; x < width; x += stepX) {
      if (inTopBottom || x < border || x >= width - border) {
        samples.push(gray[y * width + x]);
      }
    }
  }
  if (samples.length === 0) return 255;
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

/**
 * Computes average squared discrete Laplacian on sampled interior pixels.
 * Low values indicate soft/blurry captures that benefit from mild sharpening,
 * while crisp digital screenshots stay unsharpened to prevent halo artifacts.
 */
function computeLaplacianSharpness(gray: Uint8Array, width: number, height: number): number {
  if (width < 4 || height < 4) return 999;
  const stepY = Math.max(1, Math.floor(height / 180));
  const stepX = Math.max(1, Math.floor(width / 180));
  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = 1; y < height - 1; y += stepY) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += stepX) {
      const idx = row + x;
      const lap =
        4 * gray[idx] -
        gray[idx - 1] -
        gray[idx + 1] -
        gray[idx - width] -
        gray[idx + width];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }
  if (count === 0) return 999;
  const mean = sum / count;
  return Math.max(0, sumSq / count - mean * mean);
}

function applySharpen3x3(gray: Uint8Array, width: number, height: number, strength = 0.5): Uint8Array {
  const out = new Uint8Array(gray.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        out[idx] = gray[idx];
        continue;
      }
      const center = gray[idx];
      const neighbors =
        gray[idx - 1] +
        gray[idx + 1] +
        gray[idx - width] +
        gray[idx + width];
      const laplacian = 4 * center - neighbors;
      const val = Math.round(center + strength * laplacian);
      out[idx] = val < 0 ? 0 : val > 255 ? 255 : val;
    }
  }
  return out;
}

/**
 * Fast integral-image adaptive box-mean thresholding (O(W*H)).
 * Handles shadowed photos, uneven lighting, and colored WhatsApp/Telegram chat
 * bubbles much more reliably than a single global threshold.
 */
function applyAdaptiveThreshold(gray: Uint8Array, width: number, height: number, cOffset = 10): Uint8Array {
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const gRow = y * width;
    const iRow = (y + 1) * stride;
    const iPrev = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += gray[gRow + x];
      integral[iRow + x + 1] = integral[iPrev + x + 1] + rowSum;
    }
  }

  let win = Math.round(Math.min(width, height) / 22);
  if (win < 15) win = 15;
  if (win > 51) win = 51;
  const half = Math.floor(win / 2);

  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height - 1, y + half);
    const row0 = y0 * stride;
    const row1 = (y1 + 1) * stride;
    const gRow = y * width;
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width - 1, x + half);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[row1 + x1 + 1] -
        integral[row0 + x1 + 1] -
        integral[row1 + x0] +
        integral[row0 + x0];
      const localMean = sum / area;
      out[gRow + x] = gray[gRow + x] < localMean - cOffset ? 0 : 255;
    }
  }
  return out;
}

/**
 * Cleans frequent Tesseract OCR artifacts without inventing text:
 * - Fixes broken URL spacing (`http : //`, `. xyz`, `www . `)
 * - Repairs unmistakable OCR slips (`0TP` -> `OTP`, `KVC` -> `KYC`, `UP1` -> `UPI`)
 * - Removes isolated 1-character border/icon garbage lines
 */
export function cleanOcrText(raw: string): string {
  if (!raw) return '';
  const repaired = raw
    .replace(/\r\n/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\b(https?)\s*:\s*\/\s*\//gi, '$1://')
    .replace(/\bwww\s*\.\s*/gi, 'www.')
    .replace(/([a-z0-9])\s*\.\s*(xyz|top|tk|ml|ga|cf|vip|click|info|shop|buzz|link|com|in|org|net|gov|apk)\b/gi, '$1.$2')
    .replace(/\b0tp\b/gi, 'OTP')
    .replace(/\bkvc\b/gi, 'KYC')
    .replace(/\bky\s+c\b/gi, 'KYC')
    .replace(/\bup1\b/gi, 'UPI')
    .replace(/\bp1n\b/gi, 'PIN')
    .replace(/\bver[1l]fy\b/gi, 'verify')
    .replace(/\bcl1ck\b/gi, 'click')
    .replace(/\bc1ick\b/gi, 'click')
    .replace(/\bacc0unt\b/gi, 'account')
    .replace(/\bbl0cked\b/gi, 'blocked')
    .replace(/\bl0gin\b/gi, 'login')
    .replace(/\bpa55word\b/gi, 'password')
    .replace(/\bpassw0rd\b/gi, 'password')
    .replace(/[|¦](?=\s+[a-z])/g, 'I')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ');

  const lines = repaired
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      // Drop stray single-symbol noise lines typical of phone status bars or chat borders
      const meaningful = line.replace(/[^a-zA-Z0-9\u0B80-\u0BFF]/g, '');
      return meaningful.length >= 2 || /^[0-9]$/.test(line);
    });

  return lines.join('\n').trim();
}

/**
 * Prepares a screenshot or photo for Tesseract OCR:
 * - Composites alpha onto pure white
 * - Smart-scales low-resolution images up (so small text is legible) and huge photos down
 * - Detects blank / near-solid images immediately
 * - Auto-detects dark-mode screenshots using border-strip median luminance
 * - Stretches contrast robustly (1%–99% percentiles)
 * - Conditionally sharpens soft/blurry captures using Laplacian edge variance
 * - Applies integral-image adaptive B&W thresholding when mode === 'binary'
 */
export async function preprocessImageForOcr(
  sourceDataUrl: string,
  mode: OcrPreprocessMode = 'auto',
): Promise<PreprocessedResult> {
  const img = await loadImageElement(sourceDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW === 0 || srcH === 0) {
    throw new Error('The uploaded image has invalid dimensions.');
  }

  const appliedSteps: string[] = [];

  let scale = 1;
  const maxDim = Math.max(srcW, srcH);
  const minDim = Math.min(srcW, srcH);
  if (mode !== 'original') {
    if (maxDim < 1200) {
      scale = Math.min(2.6, 1600 / maxDim);
      appliedSteps.push(`Upscaled ${scale.toFixed(1)}× for readability`);
    } else if (minDim < 420 && maxDim < 1800) {
      scale = Math.min(2.0, 1800 / maxDim);
      appliedSteps.push(`Upscaled ${scale.toFixed(1)}× for small text`);
    } else if (maxDim > 2200) {
      scale = 2200 / maxDim;
      appliedSteps.push('Resized large photo for fast OCR');
    }
  } else if (maxDim > 2400) {
    scale = 2400 / maxDim;
  }

  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas image processing is unavailable in this browser.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const imageData = ctx.getImageData(0, 0, width, height);
  const px = imageData.data;
  const n = width * height;
  const gray = new Uint8Array(n);

  let lumSum = 0;
  let lumSqSum = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const l = Math.round(0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2]);
    gray[i] = l;
    lumSum += l;
    lumSqSum += l * l;
  }

  const meanLum = lumSum / n;
  const variance = Math.max(0, lumSqSum / n - meanLum * meanLum);
  const stdDev = Math.sqrt(variance);
  const looksBlank = stdDev < 6;

  if (mode === 'original') {
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width,
      height,
      appliedSteps: ['Original image (white background flattened)'],
      looksBlank,
      wasInverted: false,
      isBlurry: false,
    };
  }

  // Border-median luminance reliably distinguishes dark-mode UIs even with bright chat bubbles
  const borderMedian = computeBorderMedianLuminance(gray, width, height);
  let wasInverted = false;
  if (borderMedian < 110 || (meanLum < 95 && borderMedian < 130)) {
    for (let i = 0; i < n; i++) {
      gray[i] = 255 - gray[i];
    }
    wasInverted = true;
    appliedSteps.push('Dark-mode inverted (border-median)');
  } else {
    appliedSteps.push('Grayscale luminance normalized');
  }

  // Robust percentile contrast stretch (1% to 99%)
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[gray[i]]++;
  const lowTarget = Math.floor(n * 0.01);
  const highTarget = Math.floor(n * 0.99);
  let lowVal = 0;
  let highVal = 255;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowTarget) {
      lowVal = v;
      break;
    }
  }
  acc = 0;
  for (let v = 255; v >= 0; v--) {
    acc += hist[v];
    if (n - acc <= highTarget) {
      highVal = v;
      break;
    }
  }
  const range = Math.max(1, highVal - lowVal);
  if (range < 235 && !looksBlank) {
    for (let i = 0; i < n; i++) {
      const stretched = Math.round(((gray[i] - lowVal) * 255) / range);
      gray[i] = stretched < 0 ? 0 : stretched > 255 ? 255 : stretched;
    }
    appliedSteps.push('Contrast stretched');
  }

  // Only sharpen soft/blurry images so crisp digital screenshots stay artifact-free
  const sharpness = computeLaplacianSharpness(gray, width, height);
  const isBlurry = sharpness < 900 && !looksBlank;
  let processed: Uint8Array = gray;
  if (isBlurry) {
    processed = applySharpen3x3(gray, width, height, mode === 'binary' ? 0.6 : 0.45);
    appliedSteps.push('Conditional edge sharpen (soft image)');
  }

  // Integral-image adaptive box-mean thresholding for uneven lighting & chat bubbles
  if (mode === 'binary' && !looksBlank) {
    processed = applyAdaptiveThreshold(processed, width, height, 10);
    appliedSteps.push('Adaptive B&W threshold');
  }

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const v = processed[i];
    px[o] = v;
    px[o + 1] = v;
    px[o + 2] = v;
    px[o + 3] = 255;
  }
  ctx.putImageData(imageData, 0, 0);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width,
    height,
    appliedSteps,
    looksBlank,
    wasInverted,
    isBlurry,
  };
}

/**
 * Normalizes any browser-supported PNG/JPG/JPEG onto a clean white-backed PNG canvas
 * so server-side QR decoding handles transparent PNGs, palette PNGs, EXIF orientation,
 * and oversized smartphone photos reliably.
 */
export async function normalizeQrImageForServer(sourceDataUrl: string): Promise<{
  pngDataUrl: string;
  imageData: ImageData;
}> {
  const img = await loadImageElement(sourceDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW === 0 || srcH === 0) {
    throw new Error('The uploaded QR image appears empty or invalid.');
  }

  let scale = 1;
  const maxDim = Math.max(srcW, srcH);
  if (maxDim > 1400) {
    scale = 1400 / maxDim;
  } else if (maxDim < 280) {
    scale = Math.min(3, 560 / maxDim);
  }

  const pad = 20;
  const drawW = Math.max(1, Math.round(srcW * scale));
  const drawH = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = drawW + pad * 2;
  canvas.height = drawH + pad * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = maxDim > 1400;
  ctx.drawImage(img, pad, pad, drawW, drawH);

  return {
    pngDataUrl: canvas.toDataURL('image/png'),
    imageData: ctx.getImageData(0, 0, canvas.width, canvas.height),
  };
}
