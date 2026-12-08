/**
 * Smart Image Resizer - Pure Resize, Dimension & Adaptive Compression Engine
 * Handles unit-to-pixel conversion, canvas rendering (Padding / Crop / Rotation),
 * output MIME & filename derivation, and binary-search target file size compression.
 */

(function (global) {
  'use strict';

  function formatDimValue(val, unit) {
    if (unit === 'px') return Math.max(1, Math.round(val));
    if (unit === 'inch') return Math.max(0.01, parseFloat(val.toFixed(2)));
    return Math.max(0.1, parseFloat(val.toFixed(1)));
  }

  function convertUnitsToPixels(w, h, unit, dpi) {
    let pxW, pxH;
    switch (unit) {
      case 'mm':
        pxW = Math.round((w / 25.4) * dpi);
        pxH = Math.round((h / 25.4) * dpi);
        break;
      case 'cm':
        pxW = Math.round((w / 2.54) * dpi);
        pxH = Math.round((h / 2.54) * dpi);
        break;
      case 'inch':
        pxW = Math.round(w * dpi);
        pxH = Math.round(h * dpi);
        break;
      case 'px':
      default:
        pxW = Math.round(w);
        pxH = Math.round(h);
        break;
    }
    return { w: Math.max(1, pxW), h: Math.max(1, pxH) };
  }

  function computeCanvasDimensions(origW, origH, targetRatio) {
    const MAX_DIM = 2560;
    let canvasW, canvasH;

    if (targetRatio >= 1) {
      canvasW = Math.min(MAX_DIM, Math.max(origW, Math.round(origH * targetRatio)));
      canvasH = Math.round(canvasW / targetRatio);
    } else {
      canvasH = Math.min(MAX_DIM, Math.max(origH, Math.round(origW / targetRatio)));
      canvasW = Math.round(canvasH * targetRatio);
    }

    return { canvasW, canvasH };
  }

  function computeTargetDimensions(effectiveW, effectiveH, settings) {
    if (settings.resizeType === 'dimension') {
      const dim = settings.dimension;
      return convertUnitsToPixels(dim.w, dim.h, dim.unit, dim.dpi);
    }
    if (settings.ratio.type === 'original') {
      return { w: effectiveW, h: effectiveH };
    }
    const targetRatio = settings.ratio.w / settings.ratio.h;
    const { canvasW, canvasH } = computeCanvasDimensions(effectiveW, effectiveH, targetRatio);
    return { w: canvasW, h: canvasH };
  }

  function formatSpecLabel(settings, includeRatioPrefix = false) {
    if (settings.resizeType === 'dimension') {
      return `${settings.dimension.w}${settings.dimension.unit}`;
    }
    let ratioText = settings.ratio.type;
    if (settings.ratio.type === 'custom') {
      ratioText = `${settings.ratio.w}:${settings.ratio.h}`;
    } else if (settings.ratio.type === 'original') {
      ratioText = '원본 비율';
    }
    return includeRatioPrefix ? `비율 ${ratioText}` : ratioText;
  }

  function shouldOutputPngForTransparency(settings, hasBgRemoved = false) {
    if (settings.fitMode === 'padding' && settings.paddingColor === 'transparent') {
      return true;
    }
    if (hasBgRemoved && (settings.fitMode !== 'padding' || settings.paddingColor === 'transparent')) {
      return true;
    }
    return false;
  }

  function determineOutputMime(filename, settings, hasBgRemoved = false) {
    if (shouldOutputPngForTransparency(settings, hasBgRemoved)) {
      return 'image/png';
    }
    const ext = (filename.split('.').pop() || '').toLowerCase();
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    return 'image/jpeg';
  }

  function getOutputFilename(job) {
    const ext = job.name.split('.').pop();
    const baseName = job.name.substring(0, job.name.lastIndexOf('.')) || job.name;

    let specStr = '';
    if (job.settings.resizeType === 'dimension') {
      specStr = `${job.settings.dimension.w}${job.settings.dimension.unit}`;
    } else {
      specStr = job.settings.ratio.type === 'custom'
        ? `${job.settings.ratio.w}x${job.settings.ratio.h}`
        : job.settings.ratio.type.replace(':', 'x');
    }

    const targetExt = shouldOutputPngForTransparency(job.settings, job.hasBgRemoved) ? 'png' : ext;
    const bgSuffix = job.hasBgRemoved ? '_nobg' : '';
    const rotSuffix = job.rotation > 0 ? `_rot${job.rotation}` : '';
    const compSuffix = job.settings.compress.strategy === 'targetSize'
      ? `_${job.settings.compress.targetKb}kb`
      : `_q${Math.round(job.settings.compress.quality * 100)}`;

    return `resized_${baseName}_${specStr}_${job.settings.fitMode}${bgSuffix}${rotSuffix}${compSuffix}.${targetExt}`;
  }

  function renderResizedCanvas(img, job, effectiveW, effectiveH) {
    const canvas = document.createElement('canvas');
    canvas.width = job.targetWidth;
    canvas.height = job.targetHeight;
    const ctx = canvas.getContext('2d', { alpha: true });

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const isSwapped = job.rotation === 90 || job.rotation === 270;

    if (job.settings.fitMode === 'padding') {
      const color = job.settings.paddingColor;
      if (color === 'transparent') {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      } else {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      const scale = Math.min(canvas.width / effectiveW, canvas.height / effectiveH);
      const drawW = Math.round(effectiveW * scale);
      const drawH = Math.round(effectiveH * scale);

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((job.rotation * Math.PI) / 180);
      const imgDrawW = isSwapped ? drawH : drawW;
      const imgDrawH = isSwapped ? drawW : drawH;
      ctx.drawImage(img, -imgDrawW / 2, -imgDrawH / 2, imgDrawW, imgDrawH);
      ctx.restore();
    } else {
      const scale = Math.max(canvas.width / effectiveW, canvas.height / effectiveH);
      const drawW = Math.round(effectiveW * scale);
      const drawH = Math.round(effectiveH * scale);

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((job.rotation * Math.PI) / 180);
      const imgDrawW = isSwapped ? drawH : drawW;
      const imgDrawH = isSwapped ? drawW : drawH;
      ctx.drawImage(img, -imgDrawW / 2, -imgDrawH / 2, imgDrawW, imgDrawH);
      ctx.restore();
    }

    return canvas;
  }

  async function performAdaptiveCompression(canvas, outMime, compressSettings) {
    if (compressSettings.strategy === 'smartQuality' || outMime === 'image/png') {
      const q = outMime === 'image/png' ? 1.0 : compressSettings.quality;
      const blob = await new Promise(res => canvas.toBlob(res, outMime, q));
      return { blob, quality: q };
    }

    const targetBytes = compressSettings.targetKb * 1024;
    let low = 0.05;
    let high = 0.95;
    let bestBlob = null;
    let bestQuality = low;

    let blob = await new Promise(res => canvas.toBlob(res, outMime, high));
    if (blob.size <= targetBytes) {
      return { blob, quality: high };
    }

    for (let i = 0; i < 6; i++) {
      const mid = (low + high) / 2;
      blob = await new Promise(res => canvas.toBlob(res, outMime, mid));
      if (blob.size <= targetBytes) {
        bestBlob = blob;
        bestQuality = mid;
        low = mid;
      } else {
        high = mid;
      }
    }

    if (!bestBlob) {
      let scale = 0.85;
      while (scale >= 0.25) {
        const scaledCanvas = document.createElement('canvas');
        scaledCanvas.width = Math.round(canvas.width * scale);
        scaledCanvas.height = Math.round(canvas.height * scale);
        const sCtx = scaledCanvas.getContext('2d');
        sCtx.imageSmoothingQuality = 'high';
        sCtx.drawImage(canvas, 0, 0, scaledCanvas.width, scaledCanvas.height);

        blob = await new Promise(res => scaledCanvas.toBlob(res, outMime, 0.70));
        if (blob.size <= targetBytes) {
          return { blob, quality: 0.70, scale };
        }
        scale -= 0.15;
      }
      return { blob: blob || bestBlob, quality: 0.5 };
    }

    return { blob: bestBlob, quality: bestQuality };
  }

  global.ResizeEngine = {
    formatDimValue,
    convertUnitsToPixels,
    computeCanvasDimensions,
    computeTargetDimensions,
    formatSpecLabel,
    determineOutputMime,
    getOutputFilename,
    renderResizedCanvas,
    performAdaptiveCompression
  };
})(typeof window !== 'undefined' ? window : global);
