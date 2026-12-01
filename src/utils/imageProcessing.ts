import type { AiSegmentAnalysis, BrushSettings, WandSettings } from "../types/editor";

/**
 * Perceptual Redmean color distance normalized roughly to 0..255 scale.
 */
export function colorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const weightR = 2 + rMean / 256;
  const weightG = 4.0;
  const weightB = 2 + (255 - rMean) / 256;
  // Max possible sqrt(3*255^2 + 4*255^2 + 2*255^2) = 3 * 255 = 765
  return Math.sqrt(weightR * dr * dr + weightG * dg * dg + weightB * db * db) / 3;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.replace("#", "").trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  if (cleaned.length !== 6) return null;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return [r, g, b];
}

/**
 * Computes normalized Sobel gradient magnitude (0..1) per pixel.
 * Strong 2D lineart outlines create sharp spikes in this map.
 */
export function computeEdgeMap(
  data: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const total = width * height;
  const lum = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    lum[i] = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255;
  }

  const edges = new Float32Array(total);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const tl = lum[idx - width - 1];
      const tc = lum[idx - width];
      const tr = lum[idx - width + 1];
      const ml = lum[idx - 1];
      const mr = lum[idx + 1];
      const bl = lum[idx + width - 1];
      const bc = lum[idx + width];
      const br = lum[idx + width + 1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      edges[idx] = Math.min(1, Math.sqrt(gx * gx + gy * gy) * 0.5);
    }
  }
  return edges;
}

/**
 * Computes percentage of non-transparent pixels remaining (alpha > 10).
 */
export function computeOpaqueCoverage(data: Uint8ClampedArray): number {
  const total = data.length / 4;
  if (total === 0) return 0;
  let opaque = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 10) opaque++;
  }
  return Math.round((opaque / total) * 1000) / 10;
}

/**
 * Magic Wand / Color Flood-Fill or Global Color Removal.
 * Reads color from `originalData` so repeated adjustments stay accurate,
 * and updates alpha channel in a fresh copy of `workingData`.
 */
export function magicWandRemove(
  workingData: Uint8ClampedArray,
  originalData: Uint8ClampedArray,
  edgeMap: Float32Array,
  width: number,
  height: number,
  startX: number,
  startY: number,
  settings: WandSettings
): Uint8ClampedArray {
  const next = new Uint8ClampedArray(workingData);
  const total = width * height;
  if (startX < 0 || startX >= width || startY < 0 || startY >= height) return next;

  const seedIdx = startY * width + startX;
  const seedP = seedIdx * 4;
  const sr = originalData[seedP];
  const sg = originalData[seedP + 1];
  const sb = originalData[seedP + 2];

  const removedMask = new Uint8Array(total);
  const tol = settings.tolerance;

  if (settings.scope === "global") {
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      if (next[p + 3] === 0) continue;
      const dist = colorDistance(sr, sg, sb, originalData[p], originalData[p + 1], originalData[p + 2]);
      if (dist <= tol) {
        removedMask[i] = 1;
      }
    }
  } else {
    // Fast typed-array BFS flood fill
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    queue[tail++] = seedIdx;
    visited[seedIdx] = 1;

    while (head < tail) {
      const idx = queue[head++];
      const p = idx * 4;
      const dist = colorDistance(sr, sg, sb, originalData[p], originalData[p + 1], originalData[p + 2]);

      if (dist > tol) continue;

      // Smart outline barrier: avoid jumping across crisp dark 2D ink lines
      if (
        settings.smartOutlineLock &&
        idx !== seedIdx &&
        edgeMap[idx] > 0.36 &&
        dist > tol * 0.62
      ) {
        continue;
      }

      removedMask[idx] = 1;

      const x = idx % width;
      const y = (idx - x) / width;

      if (x > 0) {
        const n = idx - 1;
        if (!visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (x < width - 1) {
        const n = idx + 1;
        if (!visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = idx - width;
        if (!visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y < height - 1) {
        const n = idx + width;
        if (!visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }
  }

  // Apply removal
  for (let i = 0; i < total; i++) {
    if (removedMask[i]) {
      next[i * 4 + 3] = 0;
    }
  }

  // Optional 1..3px soft edge feather on newly created boundary
  if (settings.feather > 0) {
    const r = Math.min(3, Math.max(1, Math.round(settings.feather)));
    const distToRemoved = new Uint8Array(total);
    distToRemoved.fill(255);
    const bQueue = new Int32Array(total);
    let bh = 0;
    let bt = 0;

    for (let i = 0; i < total; i++) {
      if (removedMask[i]) {
        distToRemoved[i] = 0;
        bQueue[bt++] = i;
      }
    }

    while (bh < bt) {
      const idx = bQueue[bh++];
      const d = distToRemoved[idx];
      if (d >= r) continue;
      const x = idx % width;
      const y = (idx - x) / width;
      const neighbors = [
        x > 0 ? idx - 1 : -1,
        x < width - 1 ? idx + 1 : -1,
        y > 0 ? idx - width : -1,
        y < height - 1 ? idx + width : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && distToRemoved[n] > d + 1) {
          distToRemoved[n] = d + 1;
          bQueue[bt++] = n;
        }
      }
    }

    for (let i = 0; i < total; i++) {
      const d = distToRemoved[i];
      if (d > 0 && d <= r) {
        const p = i * 4;
        if (next[p + 3] > 0) {
          const factor = d / (r + 1);
          next[p + 3] = Math.round(next[p + 3] * factor);
        }
      }
    }
  }

  // Optional defringe of 1px halo against sampled background color
  if (settings.defringeOnCut) {
    decontaminateBoundaryInPlace(next, width, height, [sr, sg, sb]);
  }

  return next;
}

/**
 * Decontaminates semi-transparent or 1px rim pixels that carry color spill from
 * the background color by pulling RGB toward nearest interior opaque pixel.
 */
function decontaminateBoundaryInPlace(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  bgColor?: [number, number, number]
): void {
  const copy = new Uint8ClampedArray(data);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const a = copy[p + 3];
      if (a === 0) continue;

      // Check if adjacent to transparent pixel
      let touchesTransparent = false;
      for (let dy = -1; dy <= 1 && !touchesTransparent; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const na = copy[((y + dy) * width + (x + dx)) * 4 + 3];
          if (na < 20) {
            touchesTransparent = true;
            break;
          }
        }
      }

      if (!touchesTransparent && a >= 245) continue;

      // If pixel matches background spill closely or is semi-transparent, replace RGB with nearest solid interior pixel
      const shouldClean =
        a < 245 ||
        (bgColor && colorDistance(copy[p], copy[p + 1], copy[p + 2], bgColor[0], bgColor[1], bgColor[2]) < 52);

      if (!shouldClean) continue;

      let bestR = copy[p];
      let bestG = copy[p + 1];
      let bestB = copy[p + 2];
      let bestDist = 999;

      for (let dy = -3; dy <= 3; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -3; dx <= 3; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const np = (ny * width + nx) * 4;
          if (copy[np + 3] >= 248) {
            // Prefer interior pixel that is NOT the background color
            if (
              bgColor &&
              colorDistance(copy[np], copy[np + 1], copy[np + 2], bgColor[0], bgColor[1], bgColor[2]) < 28
            ) {
              continue;
            }
            const d = dx * dx + dy * dy;
            if (d < bestDist) {
              bestDist = d;
              bestR = copy[np];
              bestG = copy[np + 1];
              bestB = copy[np + 2];
            }
          }
        }
      }

      if (bestDist < 999) {
        data[p] = bestR;
        data[p + 1] = bestG;
        data[p + 2] = bestB;
      }
    }
  }
}

export function defringeAlphaEdge(
  workingData: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const next = new Uint8ClampedArray(workingData);
  decontaminateBoundaryInPlace(next, width, height);
  return next;
}

export function erodeAlphaEdge(
  workingData: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const next = new Uint8ClampedArray(workingData);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const a = workingData[p + 3];
      if (a === 0) continue;

      const up = workingData[((y - 1) * width + x) * 4 + 3];
      const down = workingData[((y + 1) * width + x) * 4 + 3];
      const left = workingData[(y * width + (x - 1)) * 4 + 3];
      const right = workingData[(y * width + (x + 1)) * 4 + 3];

      const minNeighbor = Math.min(up, down, left, right);
      if (minNeighbor === 0) {
        next[p + 3] = 0;
      } else if (minNeighbor < a) {
        next[p + 3] = Math.round((a + minNeighbor) * 0.45);
      }
    }
  }
  return next;
}

/**
 * Smooth brush stroke (Eraser or Restore) with Hardness, Smart Edge 2D lineart protection.
 */
export function applyBrushStroke(
  workingData: Uint8ClampedArray,
  originalData: Uint8ClampedArray,
  edgeMap: Float32Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  mode: "erase" | "restore",
  settings: BrushSettings,
  anchorColor: [number, number, number] | null
): Uint8ClampedArray {
  const next = new Uint8ClampedArray(workingData);
  const radius = Math.max(0.5, settings.size * 0.5);
  const hardness = Math.max(0, Math.min(1, settings.hardness / 100));

  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const stepSize = Math.max(1, radius * 0.25);
  const steps = Math.max(1, Math.ceil(dist / stepSize));

  // Track max brush alpha influence per pixel during this stroke segment
  for (let s = 0; s <= steps; s++) {
    const cx = x0 + (dx * s) / steps;
    const cy = y0 + (dy * s) / steps;

    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(width - 1, Math.ceil(cx + radius));
    const minY = Math.max(0, Math.floor(cy - radius));
    const maxY = Math.min(height - 1, Math.ceil(cy + radius));

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const pdx = x - cx;
        const pdy = y - cy;
        const pdist = Math.sqrt(pdx * pdx + pdy * pdy);
        if (pdist > radius) continue;

        const normDist = pdist / radius;
        let strength = 1;
        if (hardness < 0.99 && normDist > hardness) {
          const t = (normDist - hardness) / (1 - hardness);
          strength = Math.max(0, 1 - t * t * (3 - 2 * t));
        }
        if (strength <= 0.01) continue;

        const idx = y * width + x;
        const p = idx * 4;

        // Smart Edge: protect contrasting 2D character lineart/regions from accidental bleed
        if (settings.smartEdge && anchorColor) {
          const origR = originalData[p];
          const origG = originalData[p + 1];
          const origB = originalData[p + 2];
          const cDist = colorDistance(origR, origG, origB, anchorColor[0], anchorColor[1], anchorColor[2]);

          if (mode === "erase") {
            // Stop erasing if pixel color differs significantly OR sits on strong lineart border
            if (cDist > 42 || (edgeMap[idx] > 0.3 && cDist > 22)) {
              continue;
            }
          } else {
            // Restore mode with Smart Edge: resist restoring pixels that are clearly far background behind a lineart edge
            if (edgeMap[idx] > 0.35 && cDist > 68) {
              continue;
            }
          }
        }

        if (mode === "erase") {
          const targetAlpha = Math.round(next[p + 3] * (1 - strength));
          if (targetAlpha < next[p + 3]) {
            next[p + 3] = targetAlpha;
          }
        } else {
          // Restore original RGB + push alpha toward original alpha
          const origA = originalData[p + 3];
          const blendedAlpha = Math.round(next[p + 3] + (origA - next[p + 3]) * strength);
          if (blendedAlpha > next[p + 3]) {
            next[p] = originalData[p];
            next[p + 1] = originalData[p + 1];
            next[p + 2] = originalData[p + 2];
            next[p + 3] = blendedAlpha;
          } else if (next[p + 3] > 0) {
            // Also restore clean RGB if alpha is already there
            next[p] = originalData[p];
            next[p + 1] = originalData[p + 1];
            next[p + 2] = originalData[p + 2];
          }
        }
      }
    }
  }

  return next;
}

/**
 * Min-Heap for fast Competitive Geodesic Fast Marching segmentation.
 */
class MinHeap {
  private heapIdx: Int32Array;
  private heapDist: Float32Array;
  public size = 0;

  constructor(capacity: number) {
    this.heapIdx = new Int32Array(capacity);
    this.heapDist = new Float32Array(capacity);
  }

  push(idx: number, dist: number): void {
    let i = this.size++;
    this.heapIdx[i] = idx;
    this.heapDist[i] = dist;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heapDist[parent] <= this.heapDist[i]) break;
      const ti = this.heapIdx[parent];
      const td = this.heapDist[parent];
      this.heapIdx[parent] = this.heapIdx[i];
      this.heapDist[parent] = this.heapDist[i];
      this.heapIdx[i] = ti;
      this.heapDist[i] = td;
      i = parent;
    }
  }

  pop(): [number, number] {
    const topIdx = this.heapIdx[0];
    const topDist = this.heapDist[0];
    const last = --this.size;
    if (last > 0) {
      this.heapIdx[0] = this.heapIdx[last];
      this.heapDist[0] = this.heapDist[last];
      let i = 0;
      while (true) {
        let smallest = i;
        const l = i * 2 + 1;
        const r = i * 2 + 2;
        if (l < last && this.heapDist[l] < this.heapDist[smallest]) smallest = l;
        if (r < last && this.heapDist[r] < this.heapDist[smallest]) smallest = r;
        if (smallest === i) break;
        const ti = this.heapIdx[i];
        const td = this.heapDist[i];
        this.heapIdx[i] = this.heapIdx[smallest];
        this.heapDist[i] = this.heapDist[smallest];
        this.heapIdx[smallest] = ti;
        this.heapDist[smallest] = td;
        i = smallest;
      }
    }
    return [topIdx, topDist];
  }
}

function samplePatchColors(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  points: Array<{ x: number; y: number }>
): Array<[number, number, number]> {
  const colors: Array<[number, number, number]> = [];
  for (const pt of points) {
    const px = Math.max(0, Math.min(width - 1, Math.round((pt.x / 1000) * (width - 1))));
    const py = Math.max(0, Math.min(height - 1, Math.round((pt.y / 1000) * (height - 1))));
    const p = (py * width + px) * 4;
    colors.push([data[p], data[p + 1], data[p + 2]]);
  }
  return colors;
}

function minColorDistToPalette(
  r: number,
  g: number,
  b: number,
  palette: Array<[number, number, number]>
): number {
  let minD = 999;
  for (let i = 0; i < palette.length; i++) {
    const c = palette[i];
    const d = colorDistance(r, g, b, c[0], c[1], c[2]);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * AI-guided pixel-exact background removal.
 * Uses Gemini Vision spatial seeds (foregroundPoints, backgroundPoints, subjectBox, dominantBackgroundColors)
 * combined with Edge-Aware Flood Fill (for solid/gradient backdrops) or Competitive Geodesic Matting
 * (for complex/textured backdrops), preserving 100% original character pixels.
 */
export function applyAiSubjectCutout(
  originalData: Uint8ClampedArray,
  edgeMap: Float32Array,
  width: number,
  height: number,
  analysis: AiSegmentAnalysis
): Uint8ClampedArray {
  const next = new Uint8ClampedArray(originalData);
  const total = width * height;

  const fgColors = samplePatchColors(originalData, width, height, analysis.foregroundPoints);
  const bgSampledColors = samplePatchColors(originalData, width, height, analysis.backgroundPoints);
  const parsedHexColors = analysis.dominantBackgroundColors
    .map(hexToRgb)
    .filter((c): c is [number, number, number] => c !== null);
  const bgColors = [...bgSampledColors, ...parsedHexColors];

  // Build foreground protection map around AI foregroundPoints so inner highlights/white clothes stay safe
  const fgProtect = new Uint8Array(total);
  const protectRadius = Math.max(5, Math.round(Math.min(width, height) * 0.014));
  for (const pt of analysis.foregroundPoints) {
    const px = Math.max(0, Math.min(width - 1, Math.round((pt.x / 1000) * (width - 1))));
    const py = Math.max(0, Math.min(height - 1, Math.round((pt.y / 1000) * (height - 1))));
    for (let dy = -protectRadius; dy <= protectRadius; dy++) {
      const ny = py + dy;
      if (ny < 0 || ny >= height) continue;
      for (let dx = -protectRadius; dx <= protectRadius; dx++) {
        const nx = px + dx;
        if (nx < 0 || nx >= width) continue;
        if (dx * dx + dy * dy <= protectRadius * protectRadius) {
          fgProtect[ny * width + nx] = 1;
        }
      }
    }
  }

  // Fast Path: Solid or clean gradient background -> Multi-Seed Edge-Aware Flood Fill
  if (analysis.backgroundType === "solid" || analysis.backgroundType === "gradient") {
    const visited = new Uint8Array(total);
    const removed = new Uint8Array(total);
    const queue = new Int32Array(total);
    const seedColorIdx = new Int16Array(total);
    seedColorIdx.fill(-1);

    let head = 0;
    let tail = 0;

    // Seed image borders + all AI backgroundPoints (which include enclosed gaps!)
    const seedIndices: number[] = [];
    for (let x = 0; x < width; x += 4) {
      seedIndices.push(x);
      seedIndices.push((height - 1) * width + x);
    }
    for (let y = 0; y < height; y += 4) {
      seedIndices.push(y * width);
      seedIndices.push(y * width + (width - 1));
    }
    for (const pt of analysis.backgroundPoints) {
      const px = Math.max(0, Math.min(width - 1, Math.round((pt.x / 1000) * (width - 1))));
      const py = Math.max(0, Math.min(height - 1, Math.round((pt.y / 1000) * (height - 1))));
      const idx = py * width + px;
      if (!fgProtect[idx]) {
        seedIndices.push(idx);
      }
    }

    const tol = analysis.backgroundType === "solid" ? 36 : 46;

    for (const sIdx of seedIndices) {
      if (visited[sIdx] || fgProtect[sIdx]) continue;
      const sp = sIdx * 4;
      const dBg = minColorDistToPalette(originalData[sp], originalData[sp + 1], originalData[sp + 2], bgColors);
      if (dBg <= tol * 1.15) {
        visited[sIdx] = 1;
        queue[tail++] = sIdx;
      }
    }

    while (head < tail) {
      const idx = queue[head++];
      if (fgProtect[idx]) continue;

      const p = idx * 4;
      const r = originalData[p];
      const g = originalData[p + 1];
      const b = originalData[p + 2];

      const dBg = minColorDistToPalette(r, g, b, bgColors);
      if (dBg > tol) continue;

      // Protect character if color is much closer to a foreground sample AND crosses an edge
      if (edgeMap[idx] > 0.34) {
        const dFg = minColorDistToPalette(r, g, b, fgColors);
        if (dFg + 10 < dBg) continue;
      }

      removed[idx] = 1;

      const x = idx % width;
      const y = (idx - x) / width;

      const pushNeighbor = (n: number) => {
        if (!visited[n] && !fgProtect[n]) {
          // For gradient backgrounds, also check smooth local continuity
          const np = n * 4;
          const localDiff = colorDistance(r, g, b, originalData[np], originalData[np + 1], originalData[np + 2]);
          if (localDiff <= (analysis.backgroundType === "gradient" ? 26 : 36)) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
      };

      if (x > 0) pushNeighbor(idx - 1);
      if (x < width - 1) pushNeighbor(idx + 1);
      if (y > 0) pushNeighbor(idx - width);
      if (y < height - 1) pushNeighbor(idx + width);
    }

    for (let i = 0; i < total; i++) {
      if (removed[i]) next[i * 4 + 3] = 0;
    }

    // Soften 1px anti-aliased fringe & decontaminate spill
    if (bgColors.length > 0) {
      decontaminateBoundaryInPlace(next, width, height, bgColors[0]);
    }
    return next;
  }

  // Complex / Textured Background Path:
  // Multi-Source Competitive Geodesic Fast Marching on working grid + Guided Edge-Snapping Upsample
  const maxGridSide = 380;
  const scale = Math.min(1, maxGridSide / Math.max(width, height));
  const gw = Math.max(32, Math.round(width * scale));
  const gh = Math.max(32, Math.round(height * scale));
  const gTotal = gw * gh;

  const gRgb = new Uint8ClampedArray(gTotal * 3);
  const gEdge = new Float32Array(gTotal);

  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(height - 1, Math.floor((gy / gh) * height));
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.min(width - 1, Math.floor((gx / gw) * width));
      const si = sy * width + sx;
      const gi = gy * gw + gx;
      gRgb[gi * 3] = originalData[si * 4];
      gRgb[gi * 3 + 1] = originalData[si * 4 + 1];
      gRgb[gi * 3 + 2] = originalData[si * 4 + 2];
      gEdge[gi] = edgeMap[si];
    }
  }

  const distBg = new Float32Array(gTotal);
  const distFg = new Float32Array(gTotal);
  distBg.fill(1e9);
  distFg.fill(1e9);

  const bgHeap = new MinHeap(gTotal * 2);
  const fgHeap = new MinHeap(gTotal * 2);

  // Box bounds in grid coordinates
  const boxYmin = Math.max(0, Math.floor((analysis.subjectBox.ymin / 1000) * gh));
  const boxXmin = Math.max(0, Math.floor((analysis.subjectBox.xmin / 1000) * gw));
  const boxYmax = Math.min(gh - 1, Math.ceil((analysis.subjectBox.ymax / 1000) * gh));
  const boxXmax = Math.min(gw - 1, Math.ceil((analysis.subjectBox.xmax / 1000) * gw));

  // Seed background from borders outside subjectBox + AI backgroundPoints
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const gi = gy * gw + gx;
      const isBorder = gx <= 1 || gx >= gw - 2 || gy <= 1 || gy >= gh - 2;
      const outsideBox =
        gx < boxXmin - 4 || gx > boxXmax + 4 || gy < boxYmin - 4 || gy > boxYmax + 4;
      if (isBorder || (outsideBox && (gx + gy) % 3 === 0)) {
        distBg[gi] = 0;
        bgHeap.push(gi, 0);
      }
    }
  }

  for (const pt of analysis.backgroundPoints) {
    const gx = Math.max(0, Math.min(gw - 1, Math.round((pt.x / 1000) * (gw - 1))));
    const gy = Math.max(0, Math.min(gh - 1, Math.round((pt.y / 1000) * (gh - 1))));
    const gi = gy * gw + gx;
    distBg[gi] = 0;
    bgHeap.push(gi, 0);
  }

  // Seed foreground from AI foregroundPoints
  for (const pt of analysis.foregroundPoints) {
    const gx = Math.max(0, Math.min(gw - 1, Math.round((pt.x / 1000) * (gw - 1))));
    const gy = Math.max(0, Math.min(gh - 1, Math.round((pt.y / 1000) * (gh - 1))));
    const gi = gy * gw + gx;
    distFg[gi] = 0;
    fgHeap.push(gi, 0);
  }

  const edgeWeight = analysis.hasStrongOutline ? 36 : 18;

  const runDijkstra = (
    heap: MinHeap,
    distArr: Float32Array,
    ownPalette: Array<[number, number, number]>,
    otherPalette: Array<[number, number, number]>
  ) => {
    while (heap.size > 0) {
      const [u, d] = heap.pop();
      if (d > distArr[u]) continue;

      const ux = u % gw;
      const uy = (u - ux) / gw;
      const ur = gRgb[u * 3];
      const ug = gRgb[u * 3 + 1];
      const ub = gRgb[u * 3 + 2];

      const neighbors = [
        ux > 0 ? u - 1 : -1,
        ux < gw - 1 ? u + 1 : -1,
        uy > 0 ? u - gw : -1,
        uy < gh - 1 ? u + gw : -1,
      ];

      for (const v of neighbors) {
        if (v < 0) continue;
        const vr = gRgb[v * 3];
        const vg = gRgb[v * 3 + 1];
        const vb = gRgb[v * 3 + 2];

        const cDiff = colorDistance(ur, ug, ub, vr, vg, vb);
        const edgeBarrier = gEdge[v] * edgeWeight;
        // Color prior: slightly penalize moving into regions matching the opposing palette
        const dOwn = minColorDistToPalette(vr, vg, vb, ownPalette);
        const dOther = minColorDistToPalette(vr, vg, vb, otherPalette);
        const priorPenalty = dOwn > dOther + 12 ? 4.5 : 0.4;

        const stepCost = 0.6 + cDiff * 0.45 + edgeBarrier + priorPenalty;
        const nd = d + stepCost;
        if (nd < distArr[v]) {
          distArr[v] = nd;
          heap.push(v, nd);
        }
      }
    }
  };

  runDijkstra(bgHeap, distBg, bgColors, fgColors);
  runDijkstra(fgHeap, distFg, fgColors, bgColors);

  // Compute soft probability matte on grid: 1 = foreground, 0 = background
  const gAlpha = new Float32Array(gTotal);
  for (let i = 0; i < gTotal; i++) {
    const db = distBg[i];
    const df = distFg[i];
    if (df + 2.5 < db) {
      gAlpha[i] = 1;
    } else if (db + 2.5 < df) {
      gAlpha[i] = 0;
    } else {
      // Smooth boundary transition
      const ratio = db / (db + df + 1e-5);
      gAlpha[i] = Math.max(0, Math.min(1, (ratio - 0.44) / 0.12));
    }
  }

  // Upsample grid alpha to full resolution using edge-guided bilinear sampling
  for (let y = 0; y < height; y++) {
    const gyF = (y / height) * (gh - 1);
    const gy0 = Math.floor(gyF);
    const gy1 = Math.min(gh - 1, gy0 + 1);
    const ty = gyF - gy0;

    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (fgProtect[idx]) continue;

      const gxF = (x / width) * (gw - 1);
      const gx0 = Math.floor(gxF);
      const gx1 = Math.min(gw - 1, gx0 + 1);
      const tx = gxF - gx0;

      const a00 = gAlpha[gy0 * gw + gx0];
      const a10 = gAlpha[gy0 * gw + gx1];
      const a01 = gAlpha[gy1 * gw + gx0];
      const a11 = gAlpha[gy1 * gw + gx1];

      const interp =
        a00 * (1 - tx) * (1 - ty) +
        a10 * tx * (1 - ty) +
        a01 * (1 - tx) * ty +
        a11 * tx * ty;

      // Crisp 2D threshold while retaining subtle anti-aliasing on exact outline edge
      let finalAlpha = 255;
      if (interp < 0.25) {
        finalAlpha = 0;
      } else if (interp < 0.72) {
        finalAlpha = Math.round(((interp - 0.25) / 0.47) * 255);
      }
      next[idx * 4 + 3] = finalAlpha;
    }
  }

  if (bgColors.length > 0) {
    decontaminateBoundaryInPlace(next, width, height, bgColors[0]);
  }
  return next;
}

/**
 * Exports true transparent 32-bit RGBA PNG Blob (no white or solid fill).
 */
export async function exportTransparentPng(
  workingData: Uint8ClampedArray,
  width: number,
  height: number,
  options: { trim: boolean; padding?: number }
): Promise<{ blob: Blob; outWidth: number; outHeight: number }> {
  let minX = 0;
  let minY = 0;
  let maxX = width - 1;
  let maxY = height - 1;

  if (options.trim) {
    minX = width;
    minY = height;
    maxX = -1;
    maxY = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const a = workingData[(y * width + x) * 4 + 3];
        if (a > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) {
      // Everything erased: fallback to 1x1 transparent or full frame
      minX = 0;
      minY = 0;
      maxX = width - 1;
      maxY = height - 1;
    } else {
      const pad = options.padding ?? 4;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(width - 1, maxX + pad);
      maxY = Math.min(height - 1, maxY + pad);
    }
  }

  const outWidth = maxX - minX + 1;
  const outHeight = maxY - minY + 1;

  const fullCanvas = document.createElement("canvas");
  fullCanvas.width = width;
  fullCanvas.height = height;
  const fullCtx = fullCanvas.getContext("2d", { alpha: true });
  if (!fullCtx) throw new Error("Canvas 2D context unavailable");
  fullCtx.clearRect(0, 0, width, height);
  const imgData = new ImageData(new Uint8ClampedArray(workingData), width, height);
  fullCtx.putImageData(imgData, 0, 0);

  let targetCanvas = fullCanvas;
  if (options.trim && (outWidth !== width || outHeight !== height)) {
    const trimmedCanvas = document.createElement("canvas");
    trimmedCanvas.width = outWidth;
    trimmedCanvas.height = outHeight;
    const tCtx = trimmedCanvas.getContext("2d", { alpha: true });
    if (!tCtx) throw new Error("Canvas 2D context unavailable");
    tCtx.clearRect(0, 0, outWidth, outHeight);
    tCtx.drawImage(fullCanvas, minX, minY, outWidth, outHeight, 0, 0, outWidth, outHeight);
    targetCanvas = trimmedCanvas;
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    targetCanvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error("PNG export failed"));
      },
      "image/png"
    );
  });

  return { blob, outWidth, outHeight };
}
