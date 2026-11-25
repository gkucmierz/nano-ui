import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EQUIRECTANGULAR_ASPECT_RATIO,
  lonLatToEquirectUv,
  wrapEquirectangularPixel,
  computeSphericalKdeGrid,
  projectEquirectangularToOrthographicDisc
} from '../../src/utils/sphericalEquirectangular.js';
import { renderEquirectangularHeatmapRaster } from '../../src/utils/sphericalRaster.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');

describe('Spherical 2:1 Equirectangular Heatmap Rasterizer + NanoGlobe & NanoPanorama360 Coupling', () => {
  it('renders a canonical 2:1 OKLCH RGBA heatmap obeying Zero-Value Invariant and seamless antimeridian + polar wrapping', () => {
    const raster = renderEquirectangularHeatmapRaster(
      [
        { lon: 178.5, lat: 0, weight: 50 },
        { lon: 0, lat: 88, weight: 50 }
      ],
      { width: 160, height: 80, sigmaDeg: 10, palette: 'viridis', scale: 'log1p', theme: 'dark', topology: 'sphere' }
    );

    assert.equal(raster.width, 160);
    assert.equal(raster.height, 80);
    assert.equal(raster.aspectRatio, EQUIRECTANGULAR_ASPECT_RATIO);
    assert.equal(raster.data.length, 160 * 80 * 4);

    // Zero-Value Invariant: far-away empty ocean (lon=-60, lat=-40) must have alpha === 0
    const emptyUv = lonLatToEquirectUv(-60, -40);
    const emptyIdx = (Math.floor(emptyUv.v * 80) * 160 + Math.floor(emptyUv.u * 160)) * 4;
    assert.equal(raster.data[emptyIdx + 3], 0, 'Empty spherical regions must remain strictly transparent (alpha = 0)');

    // Antimeridian X wrap: hotspot at +178.5 deg must paint non-zero alpha on left edge (-179 deg)
    const leftEdgeIdx = (40 * 160 + 0) * 4;
    const rightEdgeIdx = (40 * 160 + 159) * 4;
    assert.ok(raster.data[rightEdgeIdx + 3] > 80 && raster.data[leftEdgeIdx + 3] > 80);

    // Polar Y wrap: North Pole hotspot spreads across 180 deg E at top row, ZERO bleed to Antarctica bottom row
    const northOppIdx = (0 * 160 + 0) * 4;
    const southIdx = (79 * 160 + 80) * 4;
    assert.ok(raster.data[northOppIdx + 3] > 80, 'North Pole hotspot must wrap seamlessly over the pole to 180E');
    assert.equal(raster.data[southIdx + 3], 0, 'Sphere topology must never leak North Pole heat to South Pole');
  });

  it('supports toroidal X+Y modulo wrap mode and projects 2:1 raster orthographically onto a globe disc', () => {
    assert.deepEqual(wrapEquirectangularPixel(-1, -1, 100, 50, 'torus'), { x: 99, y: 49 });
    const torus = computeSphericalKdeGrid([{ u: 0.01, v: 0.01, weight: 10 }], {
      width: 80,
      height: 40,
      sigmaDeg: 14,
      topology: 'torus'
    });
    assert.ok(torus.values[39 * 80 + 79] > 3, 'Torus mode must wrap blob modulo across both X and Y borders');

    const raster = renderEquirectangularHeatmapRaster([{ lon: 19, lat: 52, weight: 100 }], {
      width: 128,
      height: 64,
      sigmaDeg: 14
    });
    const disc = projectEquirectangularToOrthographicDisc(raster.data, 128, 64, 64, { lonDeg: 19, latDeg: 52 });
    const centerAlpha = disc[(32 * 64 + 32) * 4 + 3];
    assert.ok(centerAlpha > 100, `Expected projected hotspot alpha > 100 at globe center, got ${centerAlpha}`);
    assert.equal(disc[3], 0, 'Pixels outside globe limb must remain transparent');
  });

  it('wires :raster-layers in NanoGlobe.vue and :overlay-raster WebGL TEXTURE1 in NanoPanorama360.vue', () => {
    const globeSrc = readFileSync(resolve(ROOT, 'src/components/NanoGlobe.vue'), 'utf8');
    const panoSrc = readFileSync(resolve(ROOT, 'src/components/NanoPanorama360.vue'), 'utf8');

    assert.match(globeSrc, /rasterLayers:\s*\{/, 'NanoGlobe must declare rasterLayers prop');
    assert.match(globeSrc, /projectEquirectangularToOrthographicDisc/, 'NanoGlobe must project 2:1 rasters via L0 helper');
    assert.match(globeSrc, /nano-globe-raster-canvas/, 'NanoGlobe must mount aligned raster overlay canvas');

    assert.match(panoSrc, /overlayRaster:\s*\{/, 'NanoPanorama360 must declare overlayRaster prop');
    assert.match(panoSrc, /u_overlayTex/, 'NanoPanorama360 shader must sample 2:1 overlay texture');
    assert.match(panoSrc, /deleteTexture\(glOverlayTexture\)/, 'NanoPanorama360 must dispose overlay WebGL texture on unmount');
  });
});
