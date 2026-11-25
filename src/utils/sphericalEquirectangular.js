/**
 * Pure L0 Spherical & Equirectangular (2:1) Geometry, KDE Density Field & Orthographic Projection.
 * Mirrors `@gkucmierz/algorithms` `js/spherical_equirectangular.js` with zero DOM/Vue dependencies.
 */

export const SPHERICAL_DEG2RAD = Math.PI / 180;
export const SPHERICAL_RAD2DEG = 180 / Math.PI;
export const EQUIRECTANGULAR_ASPECT_RATIO = 2;
export const SPHERICAL_TOPOLOGIES = Object.freeze(['sphere', 'torus', 'planar']);

function clampUnit(v) {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

function posMod(n, m) {
  return ((n % m) + m) % m;
}

export function normalizeLongitudeDeg(lonDeg) {
  const raw = Number(lonDeg);
  if (!Number.isFinite(raw)) return 0;
  return posMod(raw + 180, 360) - 180;
}

export function lonLatToUnitVec3(lonDeg, latDeg) {
  const lat = Math.max(-90, Math.min(90, Number(latDeg) || 0)) * SPHERICAL_DEG2RAD;
  const lon = (Number(lonDeg) || 0) * SPHERICAL_DEG2RAD;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.cos(lon),
    y: cosLat * Math.sin(lon),
    z: Math.sin(lat)
  };
}

export function unitVec3ToLonLat(x, y, z) {
  const len = Math.hypot(x, y, z);
  if (len <= 1e-12) return { lon: 0, lat: 0 };
  const nx = x / len;
  const ny = y / len;
  const nz = clampUnit(z / len);
  return {
    lon: Math.atan2(ny, nx) * SPHERICAL_RAD2DEG,
    lat: Math.asin(nz) * SPHERICAL_RAD2DEG
  };
}

export function lonLatToEquirectUv(lonDeg, latDeg) {
  const lon = normalizeLongitudeDeg(lonDeg);
  const lat = Math.max(-90, Math.min(90, Number(latDeg) || 0));
  return {
    u: (lon + 180) / 360,
    v: (90 - lat) / 180
  };
}

export function equirectUvToLonLat(u, v) {
  return {
    lon: normalizeLongitudeDeg((Number(u) || 0) * 360 - 180),
    lat: Math.max(-90, Math.min(90, 90 - (Number(v) || 0) * 180))
  };
}

export function wrapEquirectangularPixel(px, py, width, height, topology = 'sphere') {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const x = Math.floor(px);
  const y = Math.floor(py);

  if (topology === 'planar') {
    return {
      x: Math.max(0, Math.min(w - 1, x)),
      y: Math.max(0, Math.min(h - 1, y))
    };
  }

  if (topology === 'torus') {
    return {
      x: posMod(x, w),
      y: posMod(y, h)
    };
  }

  const periodY = 2 * h;
  let ry = posMod(y, periodY);
  let flipLon = false;
  if (ry >= h) {
    ry = periodY - 1 - ry;
    flipLon = true;
  }
  const rx = posMod(flipLon ? x + Math.floor(w / 2) : x, w);
  return { x: rx, y: ry };
}

export function computeSphericalKdeGrid(points = [], options = {}) {
  const width = Math.max(8, Math.round(Number(options.width) || 256));
  const height = Math.max(4, Math.round(Number(options.height) || Math.round(width / EQUIRECTANGULAR_ASPECT_RATIO)));
  const topology = SPHERICAL_TOPOLOGIES.includes(options.topology) ? options.topology : 'sphere';
  const sigmaDeg = Math.max(0.5, Number(options.sigmaDeg) || 12);
  const cutoffSigma = Math.max(1.5, Number(options.cutoffSigma) || 3.5);

  const values = new Float32Array(width * height);
  if (!Array.isArray(points) || points.length === 0) {
    return { width, height, topology, values, maxRaw: 0 };
  }

  const normalizedPoints = [];
  for (const pt of points) {
    if (!pt) continue;
    const rawW = pt.weight !== undefined ? pt.weight : pt.value !== undefined ? pt.value : 1;
    const weight = Number(rawW);
    if (!Number.isFinite(weight) || weight <= 0) continue;

    let lon;
    let lat;
    let u;
    let v;
    if (Number.isFinite(Number(pt.lon)) && Number.isFinite(Number(pt.lat))) {
      lon = normalizeLongitudeDeg(Number(pt.lon));
      lat = Math.max(-90, Math.min(90, Number(pt.lat)));
      const uv = lonLatToEquirectUv(lon, lat);
      u = uv.u;
      v = uv.v;
    } else if (Number.isFinite(Number(pt.u)) && Number.isFinite(Number(pt.v))) {
      u = Number(pt.u);
      v = Number(pt.v);
      const ll = equirectUvToLonLat(u, v);
      lon = ll.lon;
      lat = ll.lat;
    } else {
      continue;
    }

    normalizedPoints.push({ lon, lat, u, v, weight, vec: lonLatToUnitVec3(lon, lat) });
  }

  if (normalizedPoints.length === 0) {
    return { width, height, topology, values, maxRaw: 0 };
  }

  if (topology === 'sphere') {
    const sigmaRad = sigmaDeg * SPHERICAL_DEG2RAD;
    const invSigmaSq = 1 / (sigmaRad * sigmaRad);
    const cutoffDeg = Math.min(180, sigmaDeg * cutoffSigma);
    const minDot = Math.cos(cutoffDeg * SPHERICAL_DEG2RAD);

    const cosLon = new Float64Array(width);
    const sinLon = new Float64Array(width);
    for (let x = 0; x < width; x++) {
      const lonRad = (((x + 0.5) / width) * 360 - 180) * SPHERICAL_DEG2RAD;
      cosLon[x] = Math.cos(lonRad);
      sinLon[x] = Math.sin(lonRad);
    }

    const cosLat = new Float64Array(height);
    const sinLat = new Float64Array(height);
    const rowLatDeg = new Float64Array(height);
    for (let y = 0; y < height; y++) {
      const latDeg = 90 - ((y + 0.5) / height) * 180;
      rowLatDeg[y] = latDeg;
      const latRad = latDeg * SPHERICAL_DEG2RAD;
      cosLat[y] = Math.cos(latRad);
      sinLat[y] = Math.sin(latRad);
    }

    for (const pt of normalizedPoints) {
      const ux = pt.vec.x;
      const uy = pt.vec.y;
      const uz = pt.vec.z;
      const w = pt.weight;
      const latMin = pt.lat - cutoffDeg;
      const latMax = pt.lat + cutoffDeg;

      for (let y = 0; y < height; y++) {
        const rLat = rowLatDeg[y];
        if (rLat < latMin || rLat > latMax) continue;

        const cLat = cosLat[y];
        const sLat = sinLat[y];
        const zPart = uz * sLat;
        const rowOffset = y * width;

        for (let x = 0; x < width; x++) {
          const dot = cLat * (ux * cosLon[x] + uy * sinLon[x]) + zPart;
          if (dot < minDot) continue;
          const chordHalf = Math.max(0, 1 - dot);
          values[rowOffset + x] += w * Math.exp(-chordHalf * invSigmaSq);
        }
      }
    }
  } else {
    const sigmaX = Math.max(0.5, (sigmaDeg / 360) * width);
    const sigmaY = Math.max(0.5, (sigmaDeg / 180) * height);
    const invTwoSigXSq = 1 / (2 * sigmaX * sigmaX);
    const invTwoSigYSq = 1 / (2 * sigmaY * sigmaY);
    const rxMax = Math.min(width, Math.ceil(sigmaX * cutoffSigma));
    const ryMax = Math.min(height, Math.ceil(sigmaY * cutoffSigma));
    const isTorus = topology === 'torus';

    for (const pt of normalizedPoints) {
      const cx = pt.u * width - 0.5;
      const cy = pt.v * height - 0.5;
      const baseIx = Math.round(cx);
      const baseIy = Math.round(cy);
      const w = pt.weight;

      for (let dy = -ryMax; dy <= ryMax; dy++) {
        const rawY = baseIy + dy;
        let iy;
        if (isTorus) {
          iy = posMod(rawY, height);
        } else {
          if (rawY < 0 || rawY >= height) continue;
          iy = rawY;
        }
        let ddy = rawY - cy;
        if (isTorus) {
          ddy = ((ddy + height * 1.5) % height) - height * 0.5;
        }
        const ey = ddy * ddy * invTwoSigYSq;
        const rowOffset = iy * width;

        for (let dx = -rxMax; dx <= rxMax; dx++) {
          const rawX = baseIx + dx;
          let ix;
          if (isTorus) {
            ix = posMod(rawX, width);
          } else {
            if (rawX < 0 || rawX >= width) continue;
            ix = rawX;
          }
          let ddx = rawX - cx;
          if (isTorus) {
            ddx = ((ddx + width * 1.5) % width) - width * 0.5;
          }
          const exponent = ddx * ddx * invTwoSigXSq + ey;
          if (exponent > cutoffSigma * cutoffSigma * 0.6) continue;
          values[rowOffset + ix] += w * Math.exp(-exponent);
        }
      }
    }
  }

  let maxRaw = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] > maxRaw) maxRaw = values[i];
  }

  return { width, height, topology, values, maxRaw };
}

export function sampleEquirectangularRgba(rgba, width, height, u, v, options = {}) {
  const topology = SPHERICAL_TOPOLOGIES.includes(options.topology) ? options.topology : 'sphere';
  const bilinear = options.bilinear !== false;
  const fx = u * width - 0.5;
  const fy = v * height - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);

  if (!bilinear) {
    const p = wrapEquirectangularPixel(Math.round(fx), Math.round(fy), width, height, topology);
    const idx = (p.y * width + p.x) * 4;
    return [rgba[idx] || 0, rgba[idx + 1] || 0, rgba[idx + 2] || 0, rgba[idx + 3] || 0];
  }

  const tx = fx - x0;
  const ty = fy - y0;
  const p00 = wrapEquirectangularPixel(x0, y0, width, height, topology);
  const p10 = wrapEquirectangularPixel(x0 + 1, y0, width, height, topology);
  const p01 = wrapEquirectangularPixel(x0, y0 + 1, width, height, topology);
  const p11 = wrapEquirectangularPixel(x0 + 1, y0 + 1, width, height, topology);

  const i00 = (p00.y * width + p00.x) * 4;
  const i10 = (p10.y * width + p10.x) * 4;
  const i01 = (p01.y * width + p01.x) * 4;
  const i11 = (p11.y * width + p11.x) * 4;

  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  return [
    Math.round(rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11),
    Math.round(rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11),
    Math.round(rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11),
    Math.round(rgba[i00 + 3] * w00 + rgba[i10 + 3] * w10 + rgba[i01 + 3] * w01 + rgba[i11 + 3] * w11)
  ];
}

export function camVec3ToWorldVec3(cx, cy, cz, trig) {
  const sinLon0 = trig.sinLon0 !== undefined ? trig.sinLon0 : Math.sin(trig.lon0);
  const cosLon0 = trig.cosLon0 !== undefined ? trig.cosLon0 : Math.cos(trig.lon0);
  const rx = -trig.sinLat0 * cy + trig.cosLat0 * cz;
  const ry = cx;
  const rz = trig.cosLat0 * cy + trig.sinLat0 * cz;

  return {
    wx: rx * cosLon0 - ry * sinLon0,
    wy: rx * sinLon0 + ry * cosLon0,
    wz: rz
  };
}

export function projectEquirectangularToOrthographicDisc(
  sourceRgba,
  srcW,
  srcH,
  outSize,
  camera = {},
  options = {}
) {
  const size = Math.max(16, Math.round(Number(outSize) || 256));
  const out = new Uint8ClampedArray(size * size * 4);
  if (!sourceRgba || srcW < 2 || srcH < 2) return out;

  const lon0 = camera.lon0 !== undefined ? camera.lon0 : (Number(camera.lonDeg) || 0) * SPHERICAL_DEG2RAD;
  const lat0 = camera.lat0 !== undefined ? camera.lat0 : (Number(camera.latDeg) || 0) * SPHERICAL_DEG2RAD;
  const trig = {
    lon0,
    sinLon0: camera.sinLon0 !== undefined ? camera.sinLon0 : Math.sin(lon0),
    cosLon0: camera.cosLon0 !== undefined ? camera.cosLon0 : Math.cos(lon0),
    sinLat0: camera.sinLat0 !== undefined ? camera.sinLat0 : Math.sin(lat0),
    cosLat0: camera.cosLat0 !== undefined ? camera.cosLat0 : Math.cos(lat0)
  };

  const radiusRatio = Number(options.radiusRatio) > 0 ? Number(options.radiusRatio) : 212 / 500;
  const zoom = Math.max(0.1, Number(options.zoom) || 1);
  const opacity = Math.max(0, Math.min(1, options.opacity !== undefined ? Number(options.opacity) : 1));
  const topology = SPHERICAL_TOPOLOGIES.includes(options.topology) ? options.topology : 'sphere';
  const bilinear = options.bilinear !== false;

  const half = size * 0.5;
  const sphereR = size * radiusRatio * zoom;
  if (sphereR <= 1) return out;
  const invR = 1 / sphereR;
  const edgeFeather = 1.5 * invR;

  for (let py = 0; py < size; py++) {
    const cy = -(py + 0.5 - half) * invR;
    const cy2 = cy * cy;
    if (cy2 >= 1) continue;
    const rowOff = py * size * 4;

    for (let px = 0; px < size; px++) {
      const cx = (px + 0.5 - half) * invR;
      const r2 = cx * cx + cy2;
      if (r2 >= 1) continue;

      const cz = Math.sqrt(1 - r2);
      const { wx, wy, wz } = camVec3ToWorldVec3(cx, cy, cz, trig);
      const lon = Math.atan2(wy, wx) * SPHERICAL_RAD2DEG;
      const lat = Math.asin(clampUnit(wz)) * SPHERICAL_RAD2DEG;
      const u = (lon + 180) / 360;
      const v = (90 - lat) / 180;

      const [r, g, b, a] = sampleEquirectangularRgba(sourceRgba, srcW, srcH, u, v, {
        topology,
        bilinear
      });
      if (a <= 0) continue;

      const distFromEdge = 1 - Math.sqrt(r2);
      const limbAlpha = distFromEdge < edgeFeather ? distFromEdge / edgeFeather : 1;
      const finalA = Math.round(a * opacity * limbAlpha);
      if (finalA <= 0) continue;

      const idx = rowOff + px * 4;
      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = finalA;
    }
  }

  return out;
}
