// 기프트샵 화면(pages/ShopPage.tsx)의 그림들. (중앙선 위 배경은 ShopWall.tsx)
//   CounterBackdrop: 중앙선 아래 카운터. 나뭇결과 이음 홈이 있는 나무 수납장 앞면.
//   BrushCase: 붓을 담는 큰 브러쉬 상자 (나무 틀 + 붓통처럼 세로 나무판을 이은 안쪽 + 손잡이를 가리는 앞판).
//   BrushCarousel: 상자 안 붓 진열대. 머리가 위를 향한 붓이 한 화면에 8개 서 있고, 손잡이는 나무 막대로 앞판 뒤까지 내려간다.
//     붓 머리는 그리기에서 쓰는 무늬 그대로(lib/drawing/brushPatterns.ts), 체험해보기 캔버스(EaselCanvas.tsx)에 칠해지는 것과 같은 크기로 채운다.
//     휠을 굴리면 붓이 좌우로 움직이고, 첫 붓과 마지막 붓에서 멈춘다. 붓에 마우스를 올리면 정보 카드가 뜬다.
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { SpecialBrush } from "../../lib/api";
import { DRAW_PATTERN, TEXTURE_SIZE, isTextureBrush, patternTileUrl, textureUrl } from "../../lib/drawing/brushPatterns";
import { TRIAL_SCALE } from "./EaselCanvas";

/** 체험해보기 캔버스에서 무늬 원본 1픽셀이 화면에서 몇 CSS 픽셀로 칠해지는지 (patternFor 에 TRIAL_SCALE 을 넘길 때) */
const TRIAL_PX = TRIAL_SCALE / DRAW_PATTERN.scale;

const LINE = "#2B1A1A";

/** 나뭇결 한 줄: 위에서 아래로 살짝 물결치는 선 (seed 로 모양을 정해 매번 같게 그린다) */
function grainPath(x: number, top: number, bottom: number, seed: number) {
  const amp = 3 + (seed % 5);
  const waves = 3 + (seed % 3);
  const step = (bottom - top) / (waves * 2);
  let d = `M${x} ${top}`;
  for (let i = 0; i < waves * 2; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    d += `q${dir * amp} ${step / 2} 0 ${step}`;
  }
  return d;
}

/**
 * 중앙선 아래 카운터 배경: 나무 수납장 앞면.
 * 위에 굵은 상판 띠, 그 아래 세로 문짝들이 이음 홈으로 나뉘고, 문짝마다 나뭇결과 옹이가 있다. 맨 아래는 어두운 걸레받이.
 */
export function CounterBackdrop({ className }: { className?: string }) {
  const doors = Array.from({ length: 6 }, (_, i) => i * 270);
  return (
    <svg viewBox="0 0 1600 460" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={className}>
      <rect width="1600" height="460" fill="#9A4B1C" />
      {/* 상판 띠 */}
      <rect width="1600" height="56" fill="#B25B24" />
      <path d="M0 8H1600" stroke="#D7843F" strokeWidth="5" />
      {Array.from({ length: 14 }, (_, i) => (
        <path key={i} d={`M${i * 120 + 10} ${18 + (i % 3) * 9}q60 ${i % 2 ? 6 : -6} 120 0`} fill="none" stroke="#8A3F14" strokeWidth="2.5" opacity="0.55" />
      ))}
      <rect y="56" width="1600" height="10" fill="#5E2A0E" />
      {/* 문짝 */}
      {doors.map((x, d) => (
        <g key={x}>
          <rect x={x + 8} y="74" width="254" height="318" rx="6" fill={d % 2 ? "#A3521F" : "#9C4D1C"} stroke={LINE} strokeWidth="4" />
          <path d={`M${x + 14} 388V80H${x + 256}`} fill="none" stroke="#C26F31" strokeWidth="5" strokeLinecap="round" />
          <path d={`M${x + 256} 80V386H${x + 14}`} fill="none" stroke="#6E3110" strokeWidth="5" strokeLinecap="round" />
          {Array.from({ length: 9 }, (_, g) => {
            const seed = d * 13 + g * 7;
            return <path key={g} d={grainPath(x + 30 + g * 26 + (seed % 9), 92, 372, seed)} fill="none" stroke="#6E3110" strokeWidth={g % 3 === 0 ? 3 : 2} opacity={g % 3 === 0 ? 0.55 : 0.35} strokeLinecap="round" />;
          })}
          {/* 옹이 */}
          <g transform={`translate(${x + 80 + ((d * 53) % 110)} ${150 + ((d * 71) % 170)})`} fill="none" stroke="#5E2A0E" opacity="0.6">
            <ellipse rx="10" ry="16" strokeWidth="3" />
            <ellipse rx="4" ry="8" strokeWidth="2.5" />
          </g>
          <rect x={x + 120} y="224" width="30" height="8" rx="4" fill="#E8C27A" stroke={LINE} strokeWidth="3" />
        </g>
      ))}
      {/* 걸레받이와 바닥 */}
      <rect y="398" width="1600" height="62" fill="#2E1A10" />
      <path d="M0 400H1600" stroke={LINE} strokeWidth="4" />
      <path d="M0 412H1600" stroke="#4A2C1A" strokeWidth="3" />
    </svg>
  );
}

// ── 붓 진열대 ──

/** 한 화면에 동시에 보이는 붓 수 */
export const CAROUSEL_SLOTS = 8;

/** 붓 하나의 모양 (머리가 위). 그림 좌표 0~140 폭, 머리 가운데는 대략 (70, 112) */
const HEAD_PATH = "M50 192C30 172 21 134 31 100C41 66 57 42 70 28C83 42 99 66 109 100C119 134 110 172 90 192Z";
const HEAD_CENTER = { x: 70, y: 112 };
/** 손잡이: 쇠붙이 아래에서 시작해 화면 아래 끝까지 길게 내려간다 (살짝 가늘어진다) */
const HANDLE_PATH = "M47 232H93L89 1800H51Z";
/** 무늬 브러쉬에 섞이는 붓 색 (상점 이젤 체험 캔버스와 같은 색) */
const SHOP_PAINT = "#e9474e";

/** 손잡이 나무 세 가지 (붓마다 번갈아 쓴다): 가장자리는 어둡고 가운데가 밝은 둥근 막대 */
const WOODS = [
  { id: "shop-wood-oak", stops: ["#6B3A17", "#B97A3F", "#E2B07A", "#B47436", "#5A2E10"], grain: "#6E3A14" },
  { id: "shop-wood-walnut", stops: ["#3E2010", "#7A4A28", "#A87348", "#74431F", "#331A0B"], grain: "#2E170A" },
  { id: "shop-wood-cherry", stops: ["#5E2410", "#A2492A", "#D2784E", "#9A4123", "#4E1C0B"], grain: "#5A200D" },
] as const;
const WOOD_STOPS = [0, 0.22, 0.45, 0.75, 1];

/** 붓 여러 개가 함께 쓰는 그림 재료: 나무 색, 머리·손잡이 모양 자르기 */
function SharedDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        {WOODS.map((w) => (
          <linearGradient key={w.id} id={w.id} x1="0" y1="0" x2="1" y2="0">
            {w.stops.map((c, i) => (
              <stop key={i} offset={WOOD_STOPS[i]} stopColor={c} />
            ))}
          </linearGradient>
        ))}
        <clipPath id="shop-brush-head">
          <path d={HEAD_PATH} />
        </clipPath>
        <clipPath id="shop-brush-handle">
          <path d={HANDLE_PATH} />
        </clipPath>
      </defs>
    </svg>
  );
}

/**
 * 붓 머리를 채우는 무늬: 체험해보기 캔버스에 칠해질 때와 화면에서 같은 크기로 보이게 깐다.
 * unit: 무늬 원본 1픽셀이 이 붓 그림의 몇 단위인지
 */
const HeadPattern = memo(function HeadPattern({ id, slug, unit }: { id: string; slug: string; unit: number }) {
  if (isTextureBrush(slug)) {
    // 그림 브러쉬: 그림판에 그림을 1:1 로 깐다. 그림 가운데가 붓 머리 가운데에 오게 한다
    const w = TEXTURE_SIZE.w * unit;
    const h = TEXTURE_SIZE.h * unit;
    return (
      <pattern id={id} patternUnits="userSpaceOnUse" x={HEAD_CENTER.x - w / 2} y={HEAD_CENTER.y - h / 2} width={w} height={h}>
        <image href={textureUrl(slug)} width={w} height={h} preserveAspectRatio="none" />
      </pattern>
    );
  }
  // 무늬 브러쉬: 한 칸 그림을 그림판처럼 키우고 비스듬히 깐다
  const tile = patternTileUrl(slug, SHOP_PAINT);
  const size = tile.size * DRAW_PATTERN.scale * unit;
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width={size} height={size} patternTransform={`rotate(${DRAW_PATTERN.rotate})`}>
      <image href={tile.url} width={size} height={size} preserveAspectRatio="none" />
    </pattern>
  );
});

/** 붓 머리 무늬 id. 무늬는 붓마다 하나만 만들어 진열대의 모든 칸이 함께 쓴다 */
const headPatternId = (slug: string) => `shop-head-${slug}`;

/** 쉴 틈에 한 가지씩 일을 한다 (requestIdleCallback 이 없는 브라우저는 setTimeout) */
function whenIdle(work: () => void) {
  if ("requestIdleCallback" in window) window.requestIdleCallback(work, { timeout: 2000 });
  else setTimeout(work, 50);
}
/** 미리 불러 둔 그림 (참조를 쥐고 있어 캐시에서 금방 빠지지 않게 한다) */
const warmed = new Map<string, HTMLImageElement>();

/**
 * 상자에 들어갈 붓 머리 무늬를 미리 준비해 둔다: 그림 브러쉬는 그림 파일을 내려받아 두고, 무늬 브러쉬는 한 칸 그림을 만들어 둔다.
 * 화면이 한가할 때 한 개씩 해서, 상자가 밀려 들어오거나 붓을 돌릴 때 한꺼번에 불러오느라 멈칫하지 않게 한다.
 */
export function warmBrushArt(slugs: string[]) {
  const queue = slugs.filter((slug) => !warmed.has(slug));
  const next = () => {
    const slug = queue.shift();
    if (!slug) return;
    if (warmed.has(slug)) return next();
    if (isTextureBrush(slug)) {
      const img = new Image();
      img.decoding = "async";
      img.src = textureUrl(slug);
      warmed.set(slug, img);
    } else {
      patternTileUrl(slug, SHOP_PAINT);
      warmed.set(slug, new Image());
    }
    whenIdle(next);
  };
  whenIdle(next);
}

/** 손잡이 나뭇결: 세로로 물결치는 결 몇 줄과 옹이 하나 (seed 로 붓마다 다르게, 매번 같게) */
function HandleGrain({ seed, color }: { seed: number; color: string }) {
  const lines = [52, 59, 66, 74, 81, 87];
  const knotY = 320 + ((seed * 47) % 120);
  const knotX = 62 + ((seed * 13) % 16);
  return (
    <g clipPath="url(#shop-brush-handle)">
      {lines.map((x, i) => (
        <path
          key={x}
          d={grainPath(x + ((seed + i * 3) % 4) - 2, 236, 1800, seed + i * 5)}
          fill="none"
          stroke={color}
          strokeWidth={i % 2 ? 1.4 : 2.2}
          opacity={i % 2 ? 0.35 : 0.55}
          strokeLinecap="round"
        />
      ))}
      {/* 옹이: 결이 옹이를 감싸 휘어 돈다 */}
      <g transform={`translate(${knotX} ${knotY})`} fill="none" stroke={color}>
        <ellipse rx="6" ry="13" strokeWidth="2.2" opacity="0.7" />
        <ellipse rx="2.4" ry="6" fill={color} opacity="0.55" />
        <path d="M-10 -26q-4 26 0 52M10 -26q4 26 0 52" strokeWidth="1.6" opacity="0.4" />
      </g>
      {/* 둥근 막대에 비친 빛 */}
      <path d="M61 240L59 1800" stroke="#FFFFFF" strokeWidth="6" opacity="0.16" strokeLinecap="round" />
      <path d="M63 240L61 1800" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.35" />
    </g>
  );
}

/**
 * 위를 향해 세운 붓 한 자루. 머리 무늬는 진열대가 붓마다 하나씩 만들어 둔 것(headPatternId)을 함께 쓴다.
 * memo: 진열대가 도는 동안 매 프레임 다시 그려지지 않게, 붓·불 켜짐이 바뀔 때만 다시 그린다.
 */
const UprightBrush = memo(function UprightBrush({ brush, lit }: { brush: SpecialBrush; lit: boolean }) {
  const wood = WOODS[brush.id % WOODS.length];
  const patternId = headPatternId(brush.slug);
  return (
    <svg data-brush-art viewBox="0 0 140 420" preserveAspectRatio="xMidYMin meet" className="h-full w-full overflow-visible" aria-hidden="true">
      {/* 손잡이: 나무 막대 */}
      <path d={HANDLE_PATH} fill={`url(#${wood.id})`} />
      <HandleGrain seed={brush.id} color={wood.grain} />
      <path d={HANDLE_PATH} fill="none" stroke={LINE} strokeWidth="5" strokeLinejoin="round" />
      {/* 쇠붙이 바로 아래 칠한 띠 */}
      <rect x="47" y="244" width="46" height="9" fill={LINE} opacity="0.5" />
      {/* 쇠붙이 */}
      <rect x="44" y="188" width="52" height="48" rx="5" fill="#D6D6D6" stroke={LINE} strokeWidth="5" />
      <path d="M47 200h46M47 224h46" stroke="#9A9A9A" strokeWidth="3" />
      <path d="M54 192v40" stroke="#FFFFFF" strokeWidth="3" opacity="0.7" />
      {/* 아직 안 산 붓: 쇠붙이 위에 금색 자물쇠 */}
      {!brush.owned && (
        <g>
          <path d="M64.5 211v-5a5.5 5.5 0 0 1 11 0v5" fill="none" stroke={LINE} strokeWidth="6" strokeLinecap="round" />
          <path d="M64.5 211v-5a5.5 5.5 0 0 1 11 0v5" fill="none" stroke="#C9CED6" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="60" y="209" width="20" height="15" rx="3" fill="#FFD23F" stroke={LINE} strokeWidth="2.5" />
          <circle cx="70" cy="215" r="2.2" fill={LINE} />
          <path d="M70 216v4.5" stroke={LINE} strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {/* 머리: 그리기에서 칠해지는 무늬 그대로 */}
      <g clipPath="url(#shop-brush-head)">
        <rect x="18" y="24" width="104" height="172" fill="#FFFFFF" />
        <rect x="18" y="24" width="104" height="172" fill={`url(#${patternId})`} />
      </g>
      <path d={HEAD_PATH} fill="none" stroke={lit ? "#FFD23F" : LINE} strokeWidth={lit ? 8 : 5} strokeLinejoin="round" />
      <path d="M44 172C36 150 36 122 44 100M96 172C104 150 104 124 96 102" fill="none" stroke={LINE} strokeWidth="3" strokeLinecap="round" opacity="0.4" />
    </svg>
  );
});

/** 카드 맨 위 줄이 붓 칸 높이의 어디쯤에 오는지 (붓 쇠붙이 바로 아래) */
const CARD_TOP = 0.54;

/**
 * 정보 카드를 그리는 층. 상자(BrushCase) 맨 위에 깔려, 카드가 상자 안쪽에 잘리거나 앞판에 가리지 않는다.
 * 진열대는 이 층에 카드를 옮겨 그린다 (createPortal).
 */
const CardLayer = createContext<HTMLElement | null>(null);

/** 카드와 마우스 커서 사이 간격(px) */
const CURSOR_GAP = 18;
/** 카드가 상자 가장자리에서 떨어지는 최소 간격(px) */
const EDGE_GAP = 8;

/**
 * 붓에 마우스를 올리면 뜨는 정보 카드. 마우스를 따라다닌다.
 * 보통은 커서 오른쪽 아래에 붙고, 상자 오른쪽·아래 끝에 닿으면 커서 반대쪽으로 넘어간다.
 * at: 처음 뜰 자리 (화면 좌표). 그 뒤로는 마우스가 움직일 때마다 따라간다.
 * 마우스 위치는 이 카드만 다시 그리도록 여기서 직접 받는다 (진열대 전체가 다시 그려지지 않게).
 */
function BrushInfo({ brush, kind, layer, at }: { brush: SpecialBrush; kind: string; layer: HTMLElement; at: { x: number; y: number } }) {
  const card = useRef<HTMLDivElement>(null);
  const [p, setP] = useState(at);
  useEffect(() => {
    const move = (e: MouseEvent) => setP({ x: e.clientX, y: e.clientY });
    window.addEventListener("mousemove", move);
    return () => window.removeEventListener("mousemove", move);
  }, []);
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const box = layer.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let x = p.x - box.left + CURSOR_GAP;
    let y = p.y - box.top + CURSOR_GAP;
    if (x + w > box.width - EDGE_GAP) x = p.x - box.left - CURSOR_GAP - w;
    if (y + h > box.height - EDGE_GAP) y = p.y - box.top - CURSOR_GAP - h;
    el.style.left = `${Math.max(EDGE_GAP, x)}px`;
    el.style.top = `${Math.max(EDGE_GAP, y)}px`;
    el.style.visibility = "visible";
  }, [p, layer]);
  return (
    <div ref={card} className="pointer-events-none invisible absolute left-0 top-0 z-30 origin-top-left">
      <div className="brush-card-pop w-max min-w-44 max-w-64 rounded-2xl border-[3px] border-[#F3E2C4] bg-[#2A1C17]/95 px-4 py-3 text-[#FFF8EC] shadow-xl">
        <p className="text-xs font-bold text-[#F3E2C4]/80">{kind} 브러쉬</p>
        <p className="mt-0.5 text-lg font-black leading-tight">{brush.name}</p>
        <p className={`mt-1.5 text-sm font-black ${brush.owned ? "text-[#9BD96A]" : "text-[#FFD23F]"}`}>{brush.owned ? "✓ 가지고 있어요" : `🔒 ${brush.price.toLocaleString()}셀`}</p>
        <p className="mt-1 text-xs font-bold text-[#F3E2C4]/70">{brush.owned ? "눌러서 체험해 보기" : "눌러서 사기 · 체험해 보기"}</p>
      </div>
    </div>
  );
}

/** 트랙패드처럼 조금씩 오는 휠은 이만큼(px) 모이면 붓이 한 칸 움직인다 (마우스 휠 한 칸은 보통 100px 이라 바로 한 칸) */
const WHEEL_STEP = 80;
/** 돌 때 목표 자리로 다가가는 비율 (프레임마다) */
const EASE = 0.16;

/**
 * 붓 진열대: 붓을 한 줄로 세워 두고, 한 화면에는 CAROUSEL_SLOTS 개만 보인다.
 * 마우스 휠(또는 ← → 키)로 좌우로 움직이고, 첫 붓이 왼쪽 끝에 오거나 마지막 붓이 오른쪽 끝에 오면 더 가지 않는다.
 * 가운데 붓이 가장 크고 양끝으로 갈수록 살짝 작아지고 내려가, 둥근 진열대가 도는 느낌을 준다.
 * 휠은 화면 어디서 굴려도 받는다 (data-wheel-free 가 붙은 곳은 빼고).
 * start: 처음에 왼쪽 첫 칸에 올 붓 번호 (움직일 수 있는 범위 안으로 맞춘다).
 */
export function BrushCarousel({ brushes, selected, onPick, kind, start = 0, active = true, className }: {
  brushes: SpecialBrush[];
  selected: string | null;
  onPick: (b: SpecialBrush) => void;
  kind: string;
  start?: number;
  /** false 면 휠을 받지 않는다 (상자가 화면 밖에 있을 때) */
  active?: boolean;
  className?: string;
}) {
  const n = brushes.length;
  const visible = Math.min(CAROUSEL_SLOTS, n);
  // 왼쪽 첫 칸에 올 수 있는 가장 뒤 붓 번호: 여기까지 오면 마지막 붓이 오른쪽 끝 칸에 선다
  const maxPos = Math.max(0, n - visible);
  const first = Math.max(0, Math.min(maxPos, start));
  const [pos, setPos] = useState(first);
  const posRef = useRef(first);
  const target = useRef(first);
  const raf = useRef(0);
  const [hover, setHover] = useState<number | null>(null);
  // 카드는 상자 맨 위 층(CardLayer)에 그린다. hoverAt: 카드가 처음 뜰 자리 (마우스가 들어온 곳)
  const layer = useContext(CardLayer);
  const hoverAt = useRef({ x: 0, y: 0 });
  // 붓 그림 한 단위가 화면에서 몇 CSS 픽셀인지 (붓 칸은 모두 같은 크기라 하나만 잰다).
  // 무늬를 체험해보기 캔버스와 같은 크기로 까는 데 쓴다. clientWidth 는 칸의 기울기·줄이기 변형과 상관없는 원래 크기
  const root = useRef<HTMLDivElement>(null);
  const [pxPerUnit, setPxPerUnit] = useState(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const svg = el.querySelector<SVGSVGElement>("svg[data-brush-art]");
      if (!svg) return;
      // viewBox 140×420 을 비율 그대로 칸 안에 넣는다 (meet)
      const scale = Math.min(svg.clientWidth / 140, svg.clientHeight / 420);
      if (scale > 0) setPxPerUnit(scale);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [n]);

  const turn = useCallback((by: number) => {
    const next = Math.max(0, Math.min(maxPos, target.current + by));
    // 끝에 닿았으면 더 움직이지 않는다
    if (next === target.current) return;
    target.current = next;
    cancelAnimationFrame(raf.current);
    const step = () => {
      const d = target.current - posRef.current;
      posRef.current = Math.abs(d) < 0.002 ? target.current : posRef.current + d * EASE;
      setPos(posRef.current);
      if (posRef.current !== target.current) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, [maxPos]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  useEffect(() => {
    if (maxPos === 0 || !active) return;
    // 휠 한 칸(이벤트 하나)에 붓은 많아야 한 칸만 움직인다.
    // 남은 양을 다음 칸으로 넘기지 않는다: 넘기면 한 칸이 100px(화면 배율에 따라 125·150px)일 때
    // 남은 20px 이 쌓여 몇 칸마다 한 번씩 두 칸이 돌아 버린다.
    // 트랙패드처럼 조금씩 오는 휠은 WHEEL_STEP 만큼 모이면 한 칸 돌고, 잠깐 멈추면 모은 양을 버린다.
    let acc = 0;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || (e.target instanceof Element && e.target.closest("[data-wheel-free]"))) return;
      const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const d = e.deltaMode === 1 ? raw * 40 : e.deltaMode === 2 ? raw * 400 : raw;
      if (!d) return;
      if (Math.sign(d) !== Math.sign(acc) || e.timeStamp - last > 200) acc = 0;
      last = e.timeStamp;
      acc += d;
      if (Math.abs(acc) < WHEEL_STEP) return;
      acc = 0;
      turn(Math.sign(d));
      setHover(null);
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => window.removeEventListener("wheel", onWheel);
  }, [maxPos, active, turn]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") turn(1);
    else if (e.key === "ArrowLeft") turn(-1);
    else return;
    e.preventDefault();
  };

  if (!n) return <p className="m-auto font-bold text-[#FFF8EC]">이 종류에는 아직 브러쉬가 없어요.</p>;

  // 지금 자리 앞뒤로 한 칸씩 더 그려, 양끝에서 붓이 미끄러져 들어오고 나간다 (첫 붓 앞·마지막 붓 뒤는 비워 둔다)
  const base = Math.floor(pos);
  const mid = (visible - 1) / 2;
  // 움직이는 동안 붓이 가는 쪽 반대로 살짝 기운다
  const lean = Math.max(-8, Math.min(8, (target.current - pos) * -6));
  const slots = [];
  const shownSlugs = new Set<string>();
  for (let j = Math.max(0, base - 1); j <= Math.min(n - 1, base + visible); j++) {
    const o = j - pos;
    const outside = Math.max(0, -o, o - (visible - 1));
    const opacity = 1 - Math.min(1, outside);
    if (opacity <= 0) continue;
    const b = brushes[j];
    shownSlugs.add(b.slug);
    // 가운데에서 떨어진 정도 (0: 가운데, 1: 양끝)
    const far = Math.min(1, Math.abs(o - mid) / Math.max(1, mid + 0.5));
    slots.push(
      <div
        key={j}
        // will-change: 붓 칸마다 따로 한 장으로 그려 두고 움직이기만 해서, 도는 동안 붓과 뒤 나무 벽을 매 프레임 다시 그리지 않는다
        className={`absolute inset-y-0 left-1/2 w-[12.5%] will-change-transform ${hover === j ? "z-20" : "z-0"}`}
        style={{
          opacity,
          transform: `translateX(${(o - mid - 0.5) * 100}%) translateY(${far * far * 22}px) scale(${1 - far * far * 0.08}) rotate(${lean}deg)`,
          transformOrigin: "50% 30%",
        }}
      >
        <button
          type="button"
          tabIndex={opacity < 1 ? -1 : 0}
          aria-label={`${b.name} 브러쉬, ${b.owned ? "가지고 있음" : `${b.price}셀`}`}
          onClick={() => onPick(b)}
          onMouseEnter={(e) => {
            hoverAt.current = { x: e.clientX, y: e.clientY };
            setHover(j);
          }}
          onMouseLeave={() => setHover((h) => (h === j ? null : h))}
          onFocus={(e) => {
            // 키보드로 왔을 때는 마우스 자리가 없으니 붓 쇠붙이 바로 아래에 띄운다
            if (hover !== j) {
              const r = e.currentTarget.getBoundingClientRect();
              hoverAt.current = { x: r.left + r.width / 2, y: r.top + r.height * CARD_TOP };
            }
            setHover(j);
          }}
          onBlur={() => setHover((h) => (h === j ? null : h))}
          className={`absolute inset-x-[6%] bottom-0 top-[clamp(0.75rem,3.5vh,2.25rem)] cursor-pointer outline-none transition-transform duration-300 hover:-translate-y-3 focus-visible:-translate-y-3 ${selected === b.slug ? "-translate-y-3" : ""}`}
        >
          <UprightBrush brush={b} lit={selected === b.slug || hover === j} />
        </button>
        {hover === j && layer && createPortal(<BrushInfo brush={b} kind={kind} layer={layer} at={hoverAt.current} />, layer)}
      </div>,
    );
  }

  return (
    <div ref={root} role="group" aria-label={`${kind} 브러쉬 진열대. 휠이나 왼쪽·오른쪽 화살표 키로 옆으로 넘겨요`} onKeyDown={onKey} className={`relative isolate ${className ?? ""}`}>
      <SharedDefs />
      {/* 지금 보이는 붓의 머리 무늬: 붓마다 하나씩만 만들어 둔다 (크기를 잰 뒤에) */}
      {pxPerUnit > 0 && (
        <svg width="0" height="0" className="absolute" aria-hidden="true">
          <defs>
            {[...shownSlugs].map((slug) => (
              <HeadPattern key={slug} id={headPatternId(slug)} slug={slug} unit={TRIAL_PX / pxPerUnit} />
            ))}
          </defs>
        </svg>
      )}
      {slots}
    </div>
  );
}

/** 나뭇결 무늬 (상자 나무판에 깐다): 가로로 흐르는 결 줄 */
const WOOD_GRAIN_BG =
  "repeating-linear-gradient(180deg, rgba(0,0,0,0) 0 7px, rgba(60,25,8,0.22) 7px 9px, rgba(0,0,0,0) 9px 15px, rgba(255,220,170,0.08) 15px 16px)";

/** 나무판 색 세 가지 (번갈아 이어 붙인다) */
const PLANK_COLORS = ["#B57B45", "#A86F3C", "#BF8650", "#AD7441"];
const PLANK_W = 92;

/**
 * 상자 안쪽 벽: 세로로 세운 나무판을 이어 붙인 붓통 안쪽.
 * 판마다 색이 조금씩 다르고, 세로로 물결치는 나뭇결과 가끔 옹이가 있으며, 판 사이에는 어두운 이음 홈이 있다.
 */
function PlankWall({ className }: { className?: string }) {
  const planks = Array.from({ length: Math.ceil(1600 / PLANK_W) }, (_, i) => i);
  return (
    <svg viewBox="0 0 1600 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={className}>
      <defs>
        {/* 판 하나하나가 둥글게 살짝 휜 것처럼: 가운데가 밝고 가장자리가 어둡다 */}
        <linearGradient id="shop-plank-shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3A1A08" stopOpacity="0.28" />
          <stop offset="0.18" stopColor="#3A1A08" stopOpacity="0" />
          <stop offset="0.5" stopColor="#FFE2B8" stopOpacity="0.1" />
          <stop offset="0.82" stopColor="#3A1A08" stopOpacity="0" />
          <stop offset="1" stopColor="#3A1A08" stopOpacity="0.3" />
        </linearGradient>
      </defs>
      {planks.map((p) => {
        const x = p * PLANK_W;
        return (
          <g key={p}>
            <rect x={x} y="0" width={PLANK_W} height="600" fill={PLANK_COLORS[(p * 3) % PLANK_COLORS.length]} />
            {/* 나뭇결 */}
            {Array.from({ length: 6 }, (_, g) => {
              const seed = p * 11 + g * 7;
              return (
                <path
                  key={g}
                  d={grainPath(x + 10 + g * 14 + (seed % 7), -10, 610, seed)}
                  fill="none"
                  stroke="#6B3C18"
                  strokeWidth={g % 3 === 0 ? 2.4 : 1.4}
                  opacity={g % 3 === 0 ? 0.45 : 0.28}
                  strokeLinecap="round"
                />
              );
            })}
            {/* 옹이: 판 세 개에 하나쯤 */}
            {p % 3 === 1 && (
              <g transform={`translate(${x + 30 + ((p * 17) % 32)} ${120 + ((p * 89) % 340)})`} fill="none" stroke="#5A2E10">
                <ellipse rx="9" ry="18" strokeWidth="2.6" opacity="0.6" />
                <ellipse rx="3.5" ry="8" fill="#5A2E10" opacity="0.45" />
                <path d="M-15 -36q-6 36 0 72M15 -36q6 36 0 72" strokeWidth="1.6" opacity="0.35" />
              </g>
            )}
            <rect x={x} y="0" width={PLANK_W} height="600" fill="url(#shop-plank-shade)" />
            {/* 이음 홈: 어두운 틈 + 오른쪽 판 모서리의 밝은 선 */}
            <path d={`M${x} 0V600`} stroke="#3A1A08" strokeWidth="3.5" opacity="0.75" />
            <path d={`M${x + 2.5} 0V600`} stroke="#E0A86E" strokeWidth="1.2" opacity="0.5" />
          </g>
        );
      })}
    </svg>
  );
}

/**
 * 붓을 담는 큰 브러쉬 상자: 두꺼운 나무 틀 안쪽은 붓통처럼 세로 나무판 벽이고, 붓이 그 안에 서 있다.
 * 맨 아래에는 나무 앞판이 붓 손잡이 아랫부분을 가리고, 앞판 왼쪽에는 "종류 고르기" 버튼, 가운데에는 종류 이름·붓 수, 오른쪽에는 돌리는 법을 둔다.
 * 붓은 상자 안쪽에서만 보이도록 잘린다 (양끝으로 돌아 나가는 붓도 상자 안으로 들어가는 것처럼 보인다).
 */
export function BrushCase({ kind, count, onBack, className, children }: { kind: string; count: number; onBack?: () => void; className?: string; children: ReactNode }) {
  // 붓 정보 카드를 그리는 맨 위 층 (앞판보다 위)
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  return (
    <div className={`relative flex flex-col ${className ?? ""}`}>
      {/* 나무 틀 */}
      <div
        className="relative min-h-0 flex-1 rounded-t-[28px] border-[6px] border-b-0 border-[#2B1A1A] p-[clamp(0.5rem,1.4vh,0.9rem)] pb-0 shadow-[0_-6px_24px_rgba(0,0,0,0.35)]"
        style={{ backgroundColor: "#5A2C14", backgroundImage: WOOD_GRAIN_BG }}
      >
        {/* 틀 윗면에 비친 빛 */}
        <div className="pointer-events-none absolute inset-x-6 top-1 h-1 rounded-full bg-[#C98A55]/50" aria-hidden="true" />
        {/* 안쪽: 붓통 안쪽처럼 세로 나무판을 이어 붙인 벽 */}
        <div className="relative h-full overflow-hidden rounded-t-[18px] border-4 border-b-0 border-[#2B1A1A] bg-[#A86F3C]">
          <PlankWall className="pointer-events-none absolute inset-0 h-full w-full" />
          {/* 틀 그림자: 위와 양옆이 어두워 안으로 움푹 들어간 통처럼 보인다 */}
          <div className="pointer-events-none absolute inset-0 shadow-[inset_0_26px_34px_rgba(30,12,4,0.55),inset_18px_0_26px_rgba(30,12,4,0.3),inset_-18px_0_26px_rgba(30,12,4,0.3)]" aria-hidden="true" />
          <CardLayer.Provider value={layer}>{children}</CardLayer.Provider>
        </div>
      </div>
      {/* 앞판: 손잡이 아랫부분을 가린다 */}
      <div
        className="relative z-10 -mx-[6px] -mt-[clamp(1.5rem,6vh,3.5rem)] grid h-[clamp(3.25rem,11vh,5.5rem)] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-lg border-[6px] border-[#2B1A1A] px-[clamp(0.75rem,2vw,2rem)] shadow-[0_-8px_16px_rgba(0,0,0,0.35)]"
        style={{ backgroundColor: "#7A3E1F", backgroundImage: WOOD_GRAIN_BG }}
      >
        <div className="pointer-events-none absolute inset-x-3 top-1 h-1 rounded-full bg-[#C2763C]" aria-hidden="true" />
        {/* 왼쪽: 종류 고르기로 돌아가기 */}
        <div className="justify-self-start">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-full border-[3px] border-[#F3E2C4] bg-[#2A1C17]/90 px-5 py-1.5 text-[clamp(0.95rem,2.2vh,1.15rem)] font-black text-[#FFF8EC] shadow-md transition hover:border-[#FFD23F] hover:bg-[#2A1C17] focus-visible:border-[#FFD23F] focus-visible:outline-none"
            >
              ← 종류 고르기
            </button>
          )}
        </div>
        {/* 가운데: 지금 보는 종류와 붓 수 */}
        <span className="relative rounded-full border-[3px] border-[#F3E2C4] bg-[#2A1C17]/90 px-5 py-1 text-[clamp(1rem,2.6vh,1.4rem)] font-black text-[#FFF8EC] shadow-md">
          {kind} <span className="text-[0.8em] text-[#FFD23F]">{count}개</span>
        </span>
        {/* 오른쪽: 돌리는 법 */}
        <span className="relative justify-self-end whitespace-nowrap rounded-full bg-[#2A1C17]/70 px-4 py-1 text-[clamp(0.8rem,1.9vh,1rem)] font-bold text-[#F3E2C4]">↔ 휠을 굴려 둘러보기</span>
      </div>
      {/* 붓 정보 카드 층: 상자 안쪽·앞판보다 위 */}
      <div ref={setLayer} className="pointer-events-none absolute inset-0 z-20" />
    </div>
  );
}

