/**
 * L1 Perceptual OKLCH Equirectangular (2:1) Heatmap Rasterizer.
 * Bridges L0 spherical KDE (`sphericalEquirectangular.js`) with `@gkucmierz/nano-ui`'s
 * OKLCH monotonic heatmap scale & LUT (`heatmapScale.js`), producing a canonical 2:1
 * RGBA buffer shared by both `<NanoGlobe :raster-layers>` and `<NanoPanorama360 :overlay-raster>`.
 */

import { computeHeatmapScale, buildHeatmapColorLut } from './heatmapScale.js';
import {
  EQUIRECTANGULAR_ASPECT_RATIO,
  computeSphericalKdeGrid
} from './sphericalEquirectangular.js';

/**
 * Renders a 2:1 equirectangular RGBA heatmap raster obeying the Zero-Value Invariant
 * (empty / below-floor pixels stay strictly alpha = 0 so underlying globe or 360 photo shines through).
 *
 * @param {Array<{ lon?: number, lat?: number, u?: number, v?: number, weight?: number, value?: number }>} points
 * @param {object} [options]
 * @returns {{
 *   width: number,
 *   height: number,
 *   aspectRatio: number,
 *   topology: string,
 *   maxRaw: number,
 *   values: Float32Array,
 *   data: Uint8ClampedArray
 * }}
 */
export function renderEquirectangularHeatmapRaster(points = [], options = {}) {
  const width = Math.max(8, Math.round(Number(options.width) || 256));
  const height = Math.max(4, Math.round(Number(options.height) || Math.round(width / EQUIRECTANGULAR_ASPECT_RATIO)));
  const sigmaDeg = Number(options.sigmaDeg) || 12;
  const cutoffSigma = Number(options.cutoffSigma) || 3.5;
  const topology = options.topology || 'sphere';
  const palette = options.palette || 'viridis';
  const scaleMode = options.scale || 'log1p';
  const theme = options.theme || 'dark';
  const maxAlpha = Math.max(0, Math.min(1, options.maxAlpha !== undefined ? Number(options.maxAlpha) : 0.88));
  const alphaFloor = Math.max(0, Math.min(0.5, options.alphaFloor !== undefined ? Number(options.alphaFloor) : 0.03));
  const alphaGamma = Math.max(0.2, Number(options.alphaGamma) || 0.72);

  const kde = computeSphericalKdeGrid(points, {
    width,
    height,
    sigmaDeg,
    cutoffSigma,
    topology
  });

  const data = new Uint8ClampedArray(width * height * 4);
  if (kde.maxRaw <= 0) {
    return {
      width,
      height,
      aspectRatio: width / height,
      topology: kde.topology,
      maxRaw: 0,
      values: kde.values,
      data
    };
  }

  // Collect positive samples for Pareto-resilient scale (log1p / p95 / sqrt / linear)
  const positiveSamples = [];
  const floorRaw = kde.maxRaw * alphaFloor;
  for (let i = 0; i < kde.values.length; i++) {
    const val = kde.values[i];
    if (val > floorRaw) positiveSamples.push(val);
  }

  const scale = computeHeatmapScale(positiveSamples.length > 0 ? positiveSamples : [kde.maxRaw], {
    scale: scaleMode
  });
  const lut = buildHeatmapColorLut({ palette, theme, steps: 256 });

  for (let i = 0; i < kde.values.length; i++) {
    const raw = kde.values[i];
    if (raw <= floorRaw) continue; // Zero-Value Invariant: strictly transparent (alpha = 0)
    const t = scale.normalize(raw);
    if (!Number.isFinite(t) || t <= 0) continue;

    const lutIdx = Math.min(255, Math.max(1, Math.round(t * 255))) * 4;
    const alpha = Math.round(Math.pow(t, alphaGamma) * maxAlpha * 255);
    if (alpha <= 0) continue;

    const outIdx = i * 4;
    data[outIdx] = lut[lutIdx];
    data[outIdx + 1] = lut[lutIdx + 1];
    data[outIdx + 2] = lut[lutIdx + 2];
    data[outIdx + 3] = alpha;
  }

  return {
    width,
    height,
    aspectRatio: width / height,
    topology: kde.topology,
    maxRaw: kde.maxRaw,
    values: kde.values,
    data
  };
}
