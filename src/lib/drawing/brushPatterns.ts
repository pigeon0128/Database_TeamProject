// 색칠하기 특수 브러쉬의 무늬. 붓 자국 안에 이 무늬가 드러난다 (special-brushes.html 의 무늬를 옮겨 옴).
// 어떤 브러쉬를 보여 줄지(이름·순서)는 DB special_brushes 가 정하고, 여기서는 slug 로 무늬를 그린다.
// 무늬 일부는 지금 고른 색(color)을 섞어 쓴다.
// 디자인 시안으로 만든 브러쉬(textureBrushes.ts)는 그림(webp)을 불러와 깐다. 불러오기 전에는 평균색으로 칠하고,
// 다 불러오면 useBrushTextures() 를 쓰는 화면이 다시 그린다.
import { useSyncExternalStore } from "react";
import { TEXTURE_BRUSHES } from "./textureBrushes";

const TAU = Math.PI * 2;
/** 무늬 한 칸 크기 (캔버스 픽셀) */
const TILE = 96;
/** 그림판이 커서 무늬를 이만큼 키워서 깐다 */
const PATTERN_SCALE = 1.5;
/** 무늬를 비스듬히 깐다 (도) */
const PATTERN_ROTATE = 15;

const palette = ["#f4d52e", "#f16b37", "#e9474e", "#19b7bd", "#3689e7", "#83bd3d", "#8a55c8", "#f277aa"];
const accent = (i: number) => palette[((i % palette.length) + palette.length) % palette.length];

/** 무늬마다 바탕색 */
const backgrounds: Record<string, string> = {
  wave: "#a7e7e6",
  hearts: "#ffc0d3",
  stars: "#29345f",
  rainbow: "#fff0a8",
  leaf: "#edf6d5",
  flower: "#ffe7a8",
  clouds: "#bce7fb",
  strawberries: "#ffd4c7",
  butterflies: "#e8d5fb",
  rose: "#ffe0e8",
};

/** 앱이 그릴 줄 아는 무늬인지 (DB에 앱이 모르는 slug 가 있으면 목록에서 뺀다) */
export const hasPattern = (slug: string) => slug in backgrounds || slug in TEXTURE_BRUSHES;

/** 그림으로 까는 브러쉬인지 */
export const isTextureBrush = (slug: string) => slug in TEXTURE_BRUSHES;

/** 그림 브러쉬의 그림 주소 */
export const textureUrl = (slug: string) => `/assets/brushes/${slug}.webp`;

const images = new Map<string, HTMLImageElement>();
const listeners = new Set<() => void>();
/** 그림을 하나 다 불러올 때마다 1씩 는다 (다시 그리기 신호) */
let loadedVersion = 0;

/** 그림 브러쉬의 그림. 처음 부르면 불러오기 시작하고, 다 불러오기 전에는 null */
function textureImage(slug: string) {
  let img = images.get(slug);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    img.onload = () => {
      loadedVersion++;
      listeners.forEach((f) => f());
    };
    img.src = textureUrl(slug);
    images.set(slug, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** 이음매를 만드는 겹침 띠의 폭 (그림 가로·세로에 대한 비율). 타일은 이만큼 작아진다 */
const SEAM_OVERLAP = 0.2;
/** 무늬 그림에서 찾은 이음매 양옆으로 이만큼(픽셀) 부드럽게 섞는다 */
const SEAM_FEATHER = 10;
/** 이음매 경로가 한 줄 나아갈 때 옆으로 비켜 갈 수 있는 칸 수 (그림을 돌아 지나가게) */
const SEAM_STEP = 4;
/** 또렷한 픽셀(흐리게 한 그림과 많이 다른 픽셀)이 이 비율보다 많으면 무늬 그림으로 본다 */
const DETAILED_SHARE = 0.12;
/** 무늬 그림의 바탕 밝기 변화(그라데이션)만 남기는 흐림 정도 (픽셀, 무늬보다 훨씬 크게) */
const BACKDROP_BLUR = 48;
const seamlessTiles = new Map<string, HTMLCanvasElement>();

const smooth = (x: number) => x * x * (3 - 2 * x);

/**
 * 과일·행성처럼 또렷한 무늬가 있는 그림인지 (아니면 은하수·반짝이처럼 색이 부드럽게 번지는 그림).
 * 그림을 흐리게 한 것과 원래 그림이 많이 다른 픽셀의 비율로 판단한다.
 */
function isDetailed(img: HTMLImageElement) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const pixels = (filter: string) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.filter = filter;
    g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, w, h).data;
  };
  const sharp = pixels("none");
  const blurred = pixels("blur(16px)");
  let detailed = 0;
  let total = 0;
  // 가장자리는 흐림이 바깥 투명색을 섞어 빼고, 3픽셀마다 본다
  for (let y = 40; y < h - 40; y += 3)
    for (let x = 40; x < w - 40; x += 3) {
      const i = (y * w + x) * 4;
      const d = Math.abs(sharp[i] - blurred[i]) + Math.abs(sharp[i + 1] - blurred[i + 1]) + Math.abs(sharp[i + 2] - blurred[i + 2]);
      if (d > 40) detailed++;
      total++;
    }
  return detailed > total * DETAILED_SHARE;
}

/**
 * 그림의 한쪽 방향(가로 또는 세로)을 이어 깔아도 이음줄이 안 보이게 한다.
 * 끝의 band 폭을 잘라 내고, 그 끝 부분(A)을 처음 부분(B) 위에 겹쳐 띠 처음은 A, 띠 끝은 B 가 되게 한다.
 * 그러면 타일 끝(원래 그림의 len-band 직전)과 다음 타일의 처음(A = 원래 그림의 len-band 자리)이 그대로 이어진다.
 * - 부드러운 그림: 띠 전체에 걸쳐 A에서 B로 천천히 섞는다.
 * - 무늬 그림: 섞으면 과일·행성이 반투명하게 겹쳐 보이므로, 띠 안에서 A와 B가 가장 비슷한 구불구불한 경로를 찾아
 *   경로 앞쪽은 A·뒤쪽은 B를 쓴다 (이미지 퀼팅). 경로는 주로 바탕을 지나 무늬가 잘리지 않는다.
 *   바탕에 밝기 그라데이션이 있으면 경로 양쪽 바탕색이 달라 보이므로, 아주 흐리게 본 바탕색은 띠 전체에 걸쳐
 *   천천히 섞고 나머지(무늬)만 경로를 따라 바꾼다.
 */
function seamlessAxis(src: CanvasImageSource, w: number, h: number, horizontal: boolean, detailed: boolean) {
  const len = horizontal ? w : h;
  const across = horizontal ? h : w;
  const band = Math.round(len * SEAM_OVERLAP);
  const read = document.createElement("canvas");
  read.width = w;
  read.height = h;
  const rg = read.getContext("2d", { willReadFrequently: true })!;
  rg.drawImage(src, 0, 0);
  const image = rg.getImageData(0, 0, w, h);
  const data = image.data;
  // 무늬 그림의 바탕색 (부드러운 그림은 쓰지 않아 0)
  let backdrop: Uint8ClampedArray | null = null;
  if (detailed) {
    const blurred = document.createElement("canvas");
    blurred.width = w;
    blurred.height = h;
    const bg = blurred.getContext("2d", { willReadFrequently: true })!;
    bg.filter = `blur(${BACKDROP_BLUR}px)`;
    bg.drawImage(read, 0, 0);
    backdrop = bg.getImageData(0, 0, w, h).data;
  }
  const low = (i: number) => (backdrop ? backdrop[i] : 0);
  /** 띠의 j 번째 줄, t 번째 칸의 픽셀 자리 */
  const at = (pos: number, t: number) => (horizontal ? t * w + pos : pos * w + t) * 4;

  // 칸마다 B를 쓸 비율을 정하는 이음매 자리 (부드러운 그림은 쓰지 않는다)
  const cut = new Int32Array(across);
  if (detailed) {
    // 칸마다 A와 B의 색 차이 → 한쪽 끝에서 반대쪽 끝까지 차이가 가장 적은 경로 (동적 계획법)
    const total = new Float64Array(band * across);
    for (let t = 0; t < across; t++)
      for (let j = 0; j < band; j++) {
        const ia = at(len - band + j, t);
        const ib = at(j, t);
        // 바탕색을 뺀 무늬끼리 비교한다
        const dr = data[ia] - low(ia) - data[ib] + low(ib);
        const dg = data[ia + 1] - low(ia + 1) - data[ib + 1] + low(ib + 1);
        const db = data[ia + 2] - low(ia + 2) - data[ib + 2] + low(ib + 2);
        // 띠 양 끝에는 이음매를 두지 않는다 (섞는 폭이 띠 밖으로 나간다)
        const edge = j < SEAM_FEATHER || j >= band - SEAM_FEATHER ? 1e9 : 0;
        let best = 0;
        if (t > 0) {
          best = Infinity;
          for (let k = Math.max(0, j - SEAM_STEP); k <= Math.min(band - 1, j + SEAM_STEP); k++) best = Math.min(best, total[(t - 1) * band + k]);
        }
        total[t * band + j] = dr * dr + dg * dg + db * db + edge + best;
      }
    let j = 0;
    for (let k = 1; k < band; k++) if (total[(across - 1) * band + k] < total[(across - 1) * band + j]) j = k;
    cut[across - 1] = j;
    for (let t = across - 2; t >= 0; t--) {
      const prev = cut[t + 1];
      let best = prev;
      for (let k = Math.max(0, prev - SEAM_STEP); k <= Math.min(band - 1, prev + SEAM_STEP); k++)
        if (total[t * band + k] < total[t * band + best]) best = k;
      cut[t] = best;
    }
  }

  for (let t = 0; t < across; t++)
    for (let j = 0; j < band; j++) {
      // 바탕색(부드러운 그림은 그림 전체)은 띠 전체에 걸쳐 천천히, 무늬는 이음매 경로에서 A → B
      const slow = smooth(j / (band - 1));
      const toB = detailed ? smooth(Math.min(1, Math.max(0, (j - cut[t] + SEAM_FEATHER) / (2 * SEAM_FEATHER)))) : slow;
      const ia = at(len - band + j, t);
      const ib = at(j, t);
      for (let c = 0; c < 3; c++) {
        const base = low(ia + c) * (1 - slow) + low(ib + c) * slow;
        data[ib + c] = base + (data[ia + c] - low(ia + c)) * (1 - toB) + (data[ib + c] - low(ib + c)) * toB;
      }
    }
  rg.putImageData(image, 0, 0);

  const out = document.createElement("canvas");
  out.width = horizontal ? w - band : w;
  out.height = horizontal ? h : h - band;
  out.getContext("2d")!.drawImage(read, 0, 0);
  return out;
}

/** 그림 브러쉬 그림을 이어 깔아도 이음줄이 생기지 않는 타일로 바꾼다 (한 번 만들고 기억한다) */
function seamlessTexture(slug: string, img: HTMLImageElement) {
  let tile = seamlessTiles.get(slug);
  if (!tile) {
    const detailed = isDetailed(img);
    const across = seamlessAxis(img, img.naturalWidth, img.naturalHeight, true, detailed);
    tile = seamlessAxis(across, across.width, across.height, false, detailed);
    seamlessTiles.set(slug, tile);
  }
  return tile;
}

/** 그림 브러쉬의 그림을 미리 불러온다 (무늬 브러쉬면 아무것도 안 한다) */
export function preloadBrushTexture(slug: string) {
  if (isTextureBrush(slug)) textureImage(slug);
}

/** 그림 브러쉬 그림들을 다 불러올 때까지 기다린다 (한 번 그리고 끝나는 미리보기용. 못 불러온 그림은 평균색으로 칠해진다) */
export async function loadBrushTextures(slugs: Iterable<string>) {
  await Promise.all(
    [...new Set(slugs)].filter(isTextureBrush).map((slug) => {
      textureImage(slug);
      return images.get(slug)!.decode().catch(() => {});
    }),
  );
}

/** 그림 브러쉬 그림을 새로 불러올 때마다 바뀌는 값. 그림을 쓰는 캔버스는 이 값이 바뀌면 다시 그린다 */
export function useBrushTextures() {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => loadedVersion,
  );
}

const tiles = new Map<string, HTMLCanvasElement>();

function patternTile(slug: string, color: string) {
  const key = `${slug}:${color}`;
  const cachedTile = tiles.get(key);
  if (cachedTile) return cachedTile;
  const tile = document.createElement("canvas");
  tile.width = tile.height = slug === "leaf" ? 64 : TILE;
  const g = tile.getContext("2d")!;
  if (slug === "leaf") g.scale(2 / 3, 2 / 3);
  g.fillStyle = backgrounds[slug];
  g.fillRect(0, 0, TILE, TILE);

  const line = (x1: number, y1: number, x2: number, y2: number, c: string, w = 2) => {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke();
  };
  const dot = (x: number, y: number, r: number, fill: string) => {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fillStyle = fill;
    g.fill();
  };
  const flower = (x: number, y: number, scale = 1) => {
    const petals = ["#f45f8b", "#ff8fac", "#ffb7c8"];
    for (let k = 0; k < 6; k++) {
      const a = (TAU * k) / 6;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * 6.2 * scale, y + Math.sin(a) * 6.2 * scale, 3.1 * scale, 4.8 * scale, a + Math.PI / 2, 0, TAU);
      g.fillStyle = petals[k % petals.length];
      g.fill();
      g.strokeStyle = "#71384a";
      g.lineWidth = 1.35;
      g.stroke();
    }
    dot(x, y, 3.4 * scale, "#ffd43b");
    g.strokeStyle = "#71384a";
    g.lineWidth = 1.5;
    g.stroke();
  };
  const star = (x: number, y: number, r: number, fill: string) => {
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const rr = k % 2 ? r * 0.48 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = "#fffdf9";
    g.lineWidth = 1.5;
    g.stroke();
  };
  const heart = (x: number, y: number, s: number, fill: string) => {
    g.beginPath();
    g.moveTo(x, y + s * 0.38);
    g.bezierCurveTo(x - s * 0.15, y + s * 0.23, x - s * 0.62, y - s * 0.04, x - s * 0.52, y - s * 0.35);
    g.bezierCurveTo(x - s * 0.43, y - s * 0.66, x - s * 0.08, y - s * 0.58, x, y - s * 0.33);
    g.bezierCurveTo(x + s * 0.08, y - s * 0.58, x + s * 0.43, y - s * 0.66, x + s * 0.52, y - s * 0.35);
    g.bezierCurveTo(x + s * 0.62, y - s * 0.04, x + s * 0.15, y + s * 0.23, x, y + s * 0.38);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = "#26232b";
    g.lineWidth = 1.5;
    g.stroke();
  };
  const leaf = (x: number, y: number, size: number, angle: number, fill: string) => {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(size, size);
    g.beginPath();
    g.moveTo(0, 38);
    g.quadraticCurveTo(30, 14, 0, -38);
    g.quadraticCurveTo(-30, 14, 0, 38);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = "#286b3d";
    g.lineWidth = 2.4;
    g.stroke();
    line(0, 34, 0, -34, "#f0f7c7", 2.1);
    for (const yv of [23, 10, -3, -16, -27]) {
      const span = (38 - Math.abs(yv)) * 0.48;
      line(0, yv, span, yv - 6, "#d8efaa", 1.35);
      line(0, yv, -span, yv - 6, "#d8efaa", 1.35);
    }
    g.restore();
  };
  const rose = (x: number, y: number, size: number) => {
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    leaf(-10, 10, 0.34, 0.75, "#4caa4c");
    leaf(10, 10, 0.34, -0.75, "#67bb45");
    g.beginPath();
    g.ellipse(0, 2, 15, 13, 0, 0, TAU);
    g.fillStyle = "#c92f55";
    g.fill();
    g.strokeStyle = "#77243d";
    g.lineWidth = 1.8;
    g.stroke();
    for (let k = 0; k < 6; k++) {
      const a = (TAU * k) / 6;
      g.beginPath();
      g.ellipse(Math.cos(a) * 5.2, Math.sin(a) * 4.2, 6.5, 5.5, a, 0, TAU);
      g.fillStyle = k % 2 ? "#ef5575" : "#f8768b";
      g.fill();
      g.strokeStyle = "#a62c4c";
      g.lineWidth = 1.4;
      g.stroke();
    }
    dot(0, 0, 4, "#ce3659");
    g.beginPath();
    g.moveTo(-2.2, 1);
    g.bezierCurveTo(-4, -3, 3, -4, 3, 0);
    g.bezierCurveTo(3, 4, -2, 4, -2, 1);
    g.strokeStyle = "#ffd1d8";
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
  };
  const cloud = (x: number, y: number, size: number) => {
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    g.beginPath();
    g.moveTo(-19, 8);
    g.bezierCurveTo(-25, 7, -25, -1, -20, -4);
    g.bezierCurveTo(-19, -13, -8, -17, -1, -10);
    g.bezierCurveTo(5, -21, 20, -15, 20, -6);
    g.bezierCurveTo(30, -5, 29, 8, 20, 9);
    g.closePath();
    g.fillStyle = "#fffdf9";
    g.fill();
    g.strokeStyle = "#428fc3";
    g.lineWidth = 2.4;
    g.stroke();
    g.beginPath();
    g.moveTo(-17, 8);
    g.quadraticCurveTo(0, 13, 18, 8);
    g.strokeStyle = "#c4e6fa";
    g.lineWidth = 2;
    g.stroke();
    g.restore();
  };
  const butterfly = (x: number, y: number, size: number, seed: number) => {
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    const shades = [accent(seed), accent(seed + 2), accent(seed + 4)];
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      g.beginPath();
      g.moveTo(0, -2);
      g.bezierCurveTo(3, -17, 21, -20, 20, -7);
      g.bezierCurveTo(19, 1, 8, 4, 2, 3);
      g.closePath();
      g.fillStyle = shades[0];
      g.fill();
      g.strokeStyle = "#302c35";
      g.lineWidth = 1.5;
      g.stroke();
      g.beginPath();
      g.moveTo(1, 2);
      g.bezierCurveTo(10, 0, 19, 5, 15, 13);
      g.bezierCurveTo(11, 20, 4, 13, 1, 5);
      g.closePath();
      g.fillStyle = shades[1];
      g.fill();
      g.stroke();
      g.beginPath();
      g.ellipse(11, -6, 3.5, 5, 0, 0, TAU);
      g.fillStyle = shades[2];
      g.fill();
      g.strokeStyle = "#fffdf9";
      g.lineWidth = 1;
      g.stroke();
      g.restore();
    }
    g.beginPath();
    g.ellipse(0, 2, 2.5, 12, 0, 0, TAU);
    g.fillStyle = "#302c35";
    g.fill();
    dot(0, -11, 3.2, "#302c35");
    g.beginPath();
    g.moveTo(-1, -13);
    g.quadraticCurveTo(-9, -24, -10, -17);
    g.moveTo(1, -13);
    g.quadraticCurveTo(9, -24, 10, -17);
    g.strokeStyle = "#302c35";
    g.lineWidth = 1.3;
    g.stroke();
    g.restore();
  };
  const strawberry = (x: number, y: number, size: number) => {
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    g.beginPath();
    g.moveTo(-12, -8);
    g.quadraticCurveTo(-19, -15, -9, -15);
    g.lineTo(-3, -12);
    g.lineTo(0, -19);
    g.lineTo(4, -12);
    g.lineTo(12, -15);
    g.quadraticCurveTo(19, -14, 12, -7);
    g.quadraticCurveTo(15, 8, 0, 20);
    g.quadraticCurveTo(-15, 8, -12, -8);
    g.closePath();
    g.fillStyle = "#e8494f";
    g.fill();
    g.strokeStyle = "#8f2c37";
    g.lineWidth = 1.8;
    g.stroke();
    for (let i = 0; i < 9; i++) {
      const sx = ((i % 3) - 1) * 6 + (Math.floor(i / 3) % 2) * 3;
      const sy = -5 + Math.floor(i / 3) * 7;
      g.beginPath();
      g.ellipse(sx, sy, 1.25, 2, 0, 0, TAU);
      g.fillStyle = "#ffdf63";
      g.fill();
    }
    g.beginPath();
    g.moveTo(-9, -12);
    g.quadraticCurveTo(-4, -18, 0, -13);
    g.quadraticCurveTo(4, -19, 10, -12);
    g.quadraticCurveTo(4, -10, 0, -12);
    g.quadraticCurveTo(-4, -9, -9, -12);
    g.closePath();
    g.fillStyle = "#4caa4c";
    g.fill();
    g.strokeStyle = "#286b3d";
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
  };
  /**
   * 칸 가장자리에 걸친 그림이 잘리지 않게, 칸 밖으로 나간 부분을 반대쪽 가장자리에 이어 그린다.
   * 칸을 이어 깔면 잘린 두 조각이 맞붙어 온전한 모양이 된다 (불투명한 그림에만 쓴다: 겹쳐 그리면 반투명은 진해진다).
   */
  const wrapped = (draw: () => void) => {
    for (const dy of [-TILE, 0, TILE])
      for (const dx of [-TILE, 0, TILE]) {
        g.save();
        g.translate(dx, dy);
        draw();
        g.restore();
      }
  };
  /** 같은 그림을 여러 자리에 놓는다: [x, y, 크기, (나비 색 순번)]. 가장자리에 걸친 그림은 반대쪽에 이어 그린다 */
  const place = (spots: number[][], draw: (x: number, y: number, size: number, seed: number) => void) =>
    wrapped(() => spots.forEach(([x, y, size, seed = 0]) => draw(x, y, size, seed)));

  if (slug === "flower") {
    wrapped(() => {
      for (let y = 8, row = 0; y < TILE; y += 24, row++) for (let x = 8; x < TILE; x += 24) flower(x + (row % 2) * 4, y, 0.9);
    });
  } else if (slug === "wave") {
    // 물결 12줄 × 8픽셀 = 한 칸 높이라 위아래로 이어 깔아도 간격이 같다
      wrapped(() => {
      for (let band = 0; band < 12; band++) {
        const yAt = (x: number) => band * 8 + 4 + Math.sin((x / 48) * TAU + band * 0.6) * 3;
        g.beginPath();
        for (let x = 0; x <= TILE; x += 2) g.lineTo(x, yAt(x));
        g.strokeStyle = band % 3 ? accent(band) : color;
        g.lineWidth = 3.2;
        g.stroke();
        g.beginPath();
        for (let x = 0; x <= TILE; x += 4) g.lineTo(x, yAt(x) + 2.1);
        g.strokeStyle = "#fffdf9";
        g.lineWidth = 0.7;
        g.stroke();
    }
    });
  } else if (slug === "leaf") {
    const leafGreens = ["#4aa34d", "#72bf43", "#358e4b", "#9acb45", "#48ae64", "#78c84d", "#3f9b53"];
      wrapped(() =>
      [
        [14, 17, 0.48, -0.78],
        [47, 12, 0.42, 0.38],
        [81, 20, 0.49, 1.02],
        [31, 48, 0.57, 0.16],
        [68, 51, 0.5, -0.86],
        [13, 82, 0.45, 1.12],
        [80, 81, 0.44, 0.12],
    ].forEach(([x, y, size, angle], i) => leaf(x, y, size, angle, leafGreens[i])),
    );
  } else if (slug === "rainbow") {
    const colors = [color, "#f28c48", "#f6ce4c", "#65bd79", "#4ca9db", "#806bd2"];
    for (let i = 0; i < 12; i++) {
      g.fillStyle = colors[i % colors.length];
      g.fillRect(0, i * 8, TILE, 6);
    }
    g.globalAlpha = 0.28;
    g.fillStyle = "#fffdf9";
    for (let x = -96; x < 192; x += 16) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 4, 0);
      g.lineTo(x + 100, 96);
      g.lineTo(x + 96, 96);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 1;
    wrapped(() => {
      for (let i = 0; i < 30; i++) dot((i * 31 + 5) % 96, (i * 43 + 9) % 96, 1.25, i % 2 ? "#fffdf9" : "#302c35");
      });
    } else if (slug === "stars") {
      wrapped(() => {
      for (let row = 0; row < 6; row++)
        for (let col = 0; col < 6; col++) {
          const x = 8 + col * 16 + (row % 2) * 8;
          const y = 8 + row * 16;
        star(x, y, (row + col) % 3 === 0 ? 7 : 5.5, (row + col) % 4 === 0 ? color : accent(row * 3 + col));
        if ((row + col) % 2 === 0) dot(x + 7, y + 6, 1.5, "#fffdf9");
      }
      });
    } else if (slug === "hearts") {
      wrapped(() => {
      for (let row = 0; row < 6; row++)
        for (let col = 0; col < 6; col++) {
          const x = 9 + col * 16 + (row % 2) * 4;
          const y = 9 + row * 16;
        heart(x, y, 10, (row + col) % 4 === 0 ? color : accent(row * 2 + col));
        if ((row + col) % 3 === 0) dot(x + 7, y + 6, 1.5, "#fffdf9");
      }
    });
  } else if (slug === "rose") {
    place(
      [
        [23, 23, 0.76],
        [70, 21, 0.7],
        [46, 68, 0.78],
        [0, 74, 0.55],
      ],
      rose,
    );
  } else if (slug === "clouds") {
    place(
      [
        [23, 22, 0.68],
        [70, 20, 0.62],
        [47, 55, 0.78],
        [0, 75, 0.5],
      ],
      cloud,
    );
    wrapped(() => {
      for (const [x, y] of [
        [48, 17],
        [84, 45],
        [13, 48],
        [70, 87],
      ])
        dot(x, y, 1.7, "#fffdf9");
    });
  } else if (slug === "butterflies") {
    place(
      [
        [23, 22, 0.72, 0],
        [70, 20, 0.66, 2],
        [45, 61, 0.78, 4],
        [0, 77, 0.52, 1],
      ],
      butterfly,
    );
  } else if (slug === "strawberries") {
    place(
      [
        [22, 23, 0.72],
        [69, 20, 0.66],
        [45, 64, 0.78],
        [0, 77, 0.52],
      ],
      strawberry,
    );
  }
  tiles.set(key, tile);
  return tile;
}

// ── 그리기 화면 밖(상점 붓 그림)에서 무늬를 그림판과 같은 크기로 보여 주기 ──

/** 그림 브러쉬 그림의 원래 크기 (그림판 픽셀). 그림판에 1:1 로 깐다 (textureBrushes.ts) */
export const TEXTURE_SIZE = { w: 1600, h: 1000 } as const;
/** 무늬 브러쉬를 그림판에 깔 때의 배율·기울기 (patternFor 의 기본값과 같다) */
export const DRAW_PATTERN = { scale: PATTERN_SCALE, rotate: PATTERN_ROTATE } as const;

const tileUrls = new Map<string, { url: string; size: number }>();
/** 무늬 브러쉬 한 칸 그림 (data URL)과 그 한 칸의 크기 (그림판 픽셀, 배율 적용 전) */
export function patternTileUrl(slug: string, color: string) {
  const key = `${slug}:${color}`;
  let tile = tileUrls.get(key);
  if (!tile) {
    const canvas = patternTile(slug, color);
    tile = { url: canvas.toDataURL(), size: canvas.width };
    tileUrls.set(key, tile);
  }
  return tile;
}

/** 그림판 픽셀 하나가 화면에서 몇 CSS 픽셀로 보이는지 (그리기 화면에서 마지막으로 잰 값, localStorage) */
const DRAW_SCREEN_KEY = "dorobus.drawScreenScale";
/** 아직 그리기 화면을 연 적이 없을 때: 가로 1500쯤 되는 그림판이 900px 쯤으로 보이는 보통 화면 */
const DEFAULT_DRAW_SCREEN = 0.6;

/** 그리기 화면이 그림판을 화면에 얼마만큼 줄여 보여 주는지 기억한다 (확대하지 않은 상태 기준) */
export function rememberDrawScreenScale(scale: number) {
  if (Number.isFinite(scale) && scale > 0) localStorage.setItem(DRAW_SCREEN_KEY, scale.toFixed(4));
}

/** 그림판 픽셀 하나가 화면에서 몇 CSS 픽셀인지 (상점 붓 그림의 무늬를 그림판과 같은 크기로 보이게 할 때 쓴다) */
export function drawScreenScale() {
  const v = Number(localStorage.getItem(DRAW_SCREEN_KEY));
  return Number.isFinite(v) && v > 0 ? v : DEFAULT_DRAW_SCREEN;
}

/** ctx 에서 붓 색으로 쓸 무늬. 캔버스 원점에 고정되어 획을 여러 번 나눠 그려도 무늬가 이어진다.
 *  그림 브러쉬는 기본 크기(scale = PATTERN_SCALE)에서 그림을 1:1 로 깔고, 아직 못 불러왔으면 평균색을 돌려준다.
 *  preview: 그림 한 장 안쪽만 보이는 작은 미리보기 — 이음매 없는 타일을 만들지 않고 원본 그림을 깐다
 *  (타일 만들기는 브러쉬마다 한 번 0.3초쯤 걸려, 브러쉬 목록 전체에 하면 화면이 멈춘다). */
export function patternFor(
  ctx: CanvasRenderingContext2D,
  slug: string,
  color: string,
  scale = PATTERN_SCALE,
  preview = false,
): CanvasPattern | string {
  const texture = TEXTURE_BRUSHES[slug];
  if (texture) {
    const img = textureImage(slug);
    if (!img) return texture.fallback;
    // 원본 그림은 가장자리가 서로 맞지 않아, 이어 깔 때는 이음줄이 안 보이게 고친 타일로 깐다
    const pattern = ctx.createPattern(preview ? img : seamlessTexture(slug, img), "repeat")!;
    pattern.setTransform(new DOMMatrix().scale(scale / PATTERN_SCALE));
    return pattern;
  }
  const pattern = ctx.createPattern(patternTile(slug, color), "repeat")!;
  pattern.setTransform(new DOMMatrix().scale(scale).rotate(PATTERN_ROTATE));
  return pattern;
}
