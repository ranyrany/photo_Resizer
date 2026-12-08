/**
 * Smart Image Resizer - Pure Client-Side Canvas Background Removal Algorithms
 * Zero AI / Zero Network Required:
 *  - Photoshop-style Magic Wand (Contiguous Flood-Fill with smooth alpha feathering)
 *  - Premiere Pro-style Global Color Key (Ultra Key style)
 *  - One-click Auto Corner Background Removal
 *  - Manual Eraser Brush & Original Restore Brush
 */

(function (global) {
  'use strict';

  /**
   * Weighted perceptual RGB color distance (normalized roughly to 0..255)
   */
  function colorDistance(r1, g1, b1, r2, g2, b2) {
    const rMean = (r1 + r2) * 0.5;
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    const dist = Math.sqrt(
      (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db
    );
    return dist / 3;
  }

  function smoothBorderPixels(imgData, mask, tr, tg, tb, tolerance, feather) {
    const { width, height, data } = imgData;
    const outerLimit = tolerance + feather * 2.2;

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const pos = y * width + x;
        if (mask[pos] !== 0) continue;
        const p4 = pos * 4;
        if (data[p4 + 3] === 0) continue;

        const touchesRemoved =
          mask[pos - 1] === 1 ||
          mask[pos + 1] === 1 ||
          mask[pos - width] === 1 ||
          mask[pos + width] === 1;

        if (!touchesRemoved) continue;

        const dist = colorDistance(data[p4], data[p4 + 1], data[p4 + 2], tr, tg, tb);
        if (dist < outerLimit) {
          const ratio = Math.max(
            0,
            Math.min(1, (dist - tolerance * 0.8) / (outerLimit - tolerance * 0.8))
          );
          const newAlpha = Math.round(data[p4 + 3] * (0.25 + 0.75 * ratio));
          if (newAlpha < data[p4 + 3]) {
            data[p4 + 3] = newAlpha;
          }
        }
      }
    }
  }

  function applyMagicWand(imgData, startX, startY, tolerance, feather) {
    const { width, height, data } = imgData;
    const sx = Math.max(0, Math.min(width - 1, Math.floor(startX)));
    const sy = Math.max(0, Math.min(height - 1, Math.floor(startY)));
    const startIdx = (sy * width + sx) * 4;

    const targetR = data[startIdx];
    const targetG = data[startIdx + 1];
    const targetB = data[startIdx + 2];

    const totalPixels = width * height;
    const visited = new Uint8Array(totalPixels);
    const mask = new Uint8Array(totalPixels);
    const softLimit = tolerance + Math.max(0, feather) * 1.4;

    const stack = new Int32Array(totalPixels);
    let sp = 0;
    const seedPos = sy * width + sx;
    stack[sp++] = seedPos;
    visited[seedPos] = 1;

    let removedCount = 0;

    while (sp > 0) {
      const pos = stack[--sp];
      const p4 = pos * 4;
      const alpha = data[p4 + 3];
      const dist = colorDistance(data[p4], data[p4 + 1], data[p4 + 2], targetR, targetG, targetB);

      if (alpha === 0 || dist <= tolerance) {
        mask[pos] = 1;
        if (alpha > 0) {
          data[p4 + 3] = 0;
          removedCount++;
        }

        const x = pos % width;
        const y = (pos - x) / width;

        if (x > 0) {
          const left = pos - 1;
          if (!visited[left]) { visited[left] = 1; stack[sp++] = left; }
        }
        if (x + 1 < width) {
          const right = pos + 1;
          if (!visited[right]) { visited[right] = 1; stack[sp++] = right; }
        }
        if (y > 0) {
          const up = pos - width;
          if (!visited[up]) { visited[up] = 1; stack[sp++] = up; }
        }
        if (y + 1 < height) {
          const down = pos + width;
          if (!visited[down]) { visited[down] = 1; stack[sp++] = down; }
        }
      } else if (feather > 0 && dist <= softLimit) {
        const factor = (dist - tolerance) / (softLimit - tolerance);
        const newAlpha = Math.round(alpha * factor);
        if (newAlpha < alpha) {
          data[p4 + 3] = newAlpha;
          mask[pos] = 2;
        }
      }
    }

    if (feather > 0 && removedCount > 0) {
      smoothBorderPixels(imgData, mask, targetR, targetG, targetB, tolerance, feather);
    }

    return {
      removedCount,
      targetRgb: [targetR, targetG, targetB]
    };
  }

  function applyGlobalColorKey(imgData, targetRgb, tolerance, feather) {
    const { data } = imgData;
    const [tr, tg, tb] = targetRgb;
    const softLimit = tolerance + Math.max(0, feather) * 1.4;
    let removedCount = 0;

    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha === 0) continue;

      const dist = colorDistance(data[i], data[i + 1], data[i + 2], tr, tg, tb);
      if (dist <= tolerance) {
        data[i + 3] = 0;
        removedCount++;
      } else if (feather > 0 && dist <= softLimit) {
        const factor = (dist - tolerance) / (softLimit - tolerance);
        const smooth = factor * factor * (3 - 2 * factor);
        const newAlpha = Math.round(alpha * smooth);
        if (newAlpha < alpha) {
          data[i + 3] = newAlpha;
        }
      }
    }

    return { removedCount, targetRgb };
  }

  function applyAutoCornerRemoval(imgData, tolerance, feather) {
    const { width, height } = imgData;
    const corners = [
      [1, 1],
      [Math.max(0, width - 2), 1],
      [1, Math.max(0, height - 2)],
      [Math.max(0, width - 2), Math.max(0, height - 2)]
    ];

    let totalRemoved = 0;
    let mainRgb = [255, 255, 255];

    for (let i = 0; i < corners.length; i++) {
      const [cx, cy] = corners[i];
      const idx = (cy * width + cx) * 4;
      if (imgData.data[idx + 3] === 0) continue;
      const res = applyMagicWand(imgData, cx, cy, tolerance, feather);
      if (i === 0) mainRgb = res.targetRgb;
      totalRemoved += res.removedCount;
    }

    return { removedCount: totalRemoved, targetRgb: mainRgb };
  }

  function applyBrushStroke(workData, origData, x0, y0, x1, y1, radius, mode) {
    const { width, height, data } = workData;
    const orig = origData.data;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(1, radius * 0.25);
    const steps = Math.max(1, Math.ceil(dist / step));
    const rSq = radius * radius;
    const innerR = radius * 0.7;

    for (let s = 0; s <= steps; s++) {
      const cx = x0 + (dx * s) / steps;
      const cy = y0 + (dy * s) / steps;

      const minX = Math.max(0, Math.floor(cx - radius));
      const maxX = Math.min(width - 1, Math.ceil(cx + radius));
      const minY = Math.max(0, Math.floor(cy - radius));
      const maxY = Math.min(height - 1, Math.ceil(cy + radius));

      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const ddx = px - cx;
          const ddy = py - cy;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 > rSq) continue;

          const p4 = (py * width + px) * 4;
          const d = Math.sqrt(d2);
          const strength = d <= innerR ? 1 : Math.max(0, 1 - (d - innerR) / (radius - innerR));

          if (mode === 'erase') {
            const curA = data[p4 + 3];
            const nextA = Math.round(curA * (1 - strength));
            if (nextA < curA) data[p4 + 3] = nextA;
          } else if (mode === 'restore') {
            data[p4] = orig[p4];
            data[p4 + 1] = orig[p4 + 1];
            data[p4 + 2] = orig[p4 + 2];
            const origA = orig[p4 + 3];
            const curA = data[p4 + 3];
            const nextA = Math.min(origA, Math.round(curA + (origA - curA) * strength));
            data[p4 + 3] = nextA;
          }
        }
      }
    }
  }

  global.BgEngine = {
    colorDistance,
    applyMagicWand,
    applyGlobalColorKey,
    applyAutoCornerRemoval,
    applyBrushStroke
  };
})(typeof window !== 'undefined' ? window : global);
