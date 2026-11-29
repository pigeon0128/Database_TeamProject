// 기프트샵 화면(pages/ShopPage.tsx)의 그림들. (중앙선 위 배경은 ShopWall.tsx)
//   CounterBackdrop: 중앙선 아래 카운터. 나뭇결과 이음 홈이 있는 나무 수납장 앞면.
//   BrushBox: 중앙선 아래의 브러쉬 상자. 붓들이 가운데를 중심으로 부채꼴로 퍼져 놓이고, 붓 머리는 아래를 향한다.
//     붓 머리는 그리기에서 쓰는 무늬 그대로(lib/drawing/brushPatterns.ts) 채운다. 무늬 크기·기울기도 그리기 화면에서 보이는 것과 같게 맞춘다.
//     상자 하나에 10개씩 담는다 (ShopPage).
//     붓 아래 이름표는 두지 않고, 붓에 마우스를 올리거나 키보드로 가면 붓 옆에 이름·가격이 뜬다.
//     상자를 넘기면 원래 붓과 새 붓이 한 줄로 이어 붙은 채 한쪽으로 함께 밀려간다 (다음: 왼쪽으로, 이전: 오른쪽으로).
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { SpecialBrush } from "../../lib/api";
import { DRAW_PATTERN, TEXTURE_SIZE, drawScreenScale, isTextureBrush, patternTileUrl, textureUrl } from "../../lib/drawing/brushPatterns";

const LINE = "#2B1A1A";
const WOOD_DARK = "#4A2615";
const WOOD = "#7A3E1F";
const WOOD_LIGHT = "#A0582C";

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

/** 붓 하나의 모양 (머리가 아래, 손잡이 끝이 (0,0)). 머리 가운데는 대략 y=245 */
const HEAD_PATH = "M-14 196C-34 214-36 256-14 280C-4 291 2 298 4 306C10 292 30 270 32 244C34 220 22 204 14 196Z";
const HEAD_CENTER = 245;
/** 무늬 브러쉬에 섞이는 붓 색 (상점 이젤 체험 캔버스와 같은 색) */
const SHOP_PAINT = "#e9474e";

/**
 * 붓 머리를 채우는 무늬: 그리기 화면에서 칠할 때와 화면에서 같은 크기·같은 기울기로 보이게 깐다.
 * unit: 그림판 픽셀 하나가 이 상자 그림의 몇 단위인지. angle: 이 붓이 기운 각도 (무늬는 화면 기준으로 바로 세운다)
 */
function HeadPattern({ id, slug, unit, angle }: { id: string; slug: string; unit: number; angle: number }) {
  if (isTextureBrush(slug)) {
    // 그림 브러쉬: 그림판에 그림을 1:1 로 깐다. 그림 가운데가 붓 머리 가운데에 오게 한다
    const w = TEXTURE_SIZE.w * unit;
    const h = TEXTURE_SIZE.h * unit;
    return (
      <pattern id={id} patternUnits="userSpaceOnUse" x={-w / 2} y={HEAD_CENTER - h / 2} width={w} height={h} patternTransform={`rotate(${-angle} 0 ${HEAD_CENTER})`}>
        <image href={textureUrl(slug)} width={w} height={h} preserveAspectRatio="none" />
      </pattern>
    );
  }
  // 무늬 브러쉬: 한 칸 그림을 그림판처럼 키우고 비스듬히 깐다
  const tile = patternTileUrl(slug, SHOP_PAINT);
  const size = tile.size * DRAW_PATTERN.scale * unit;
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width={size} height={size} patternTransform={`rotate(${DRAW_PATTERN.rotate - angle})`}>
      <image href={tile.url} width={size} height={size} preserveAspectRatio="none" />
    </pattern>
  );
}

function Brush({ brush, selected, onPick, onHover, unit, angle }: {
  brush: SpecialBrush;
  selected: boolean;
  onPick: () => void;
  onHover: (on: boolean) => void;
  unit: number;
  angle: number;
}) {
  const patternId = `brush-pattern-${brush.slug}`;
  const clipId = `brush-head-${brush.slug}`;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onPick();
    }
  };
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${brush.name} 브러쉬, ${brush.owned ? "가지고 있음" : `${brush.price}셀`}`}
      onClick={onPick}
      onKeyDown={onKey}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      className={`cursor-pointer outline-none transition-[translate] duration-300 hover:-translate-y-4 focus-visible:-translate-y-4 ${selected ? "-translate-y-4" : ""}`}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={HEAD_PATH} />
        </clipPath>
        <HeadPattern id={patternId} slug={brush.slug} unit={unit} angle={angle} />
      </defs>
      {/* 손잡이: 끝은 가늘고 쇠붙이 쪽이 굵다 */}
      <path d="M-7 10Q0-4 7 10L15 172H-15Z" fill="#F5A04B" stroke={LINE} strokeWidth="5" strokeLinejoin="round" />
      <path d="M-5 14L-12 168H-4L0 14Z" fill="#E07B30" />
      <circle cx="4" cy="40" r="2.5" fill="#FFFFFF" opacity="0.8" />
      {/* 쇠붙이 */}
      <rect x="-15" y="172" width="30" height="26" rx="3" fill="#D6D6D6" stroke={LINE} strokeWidth="5" />
      <path d="M-13 182h26M-13 189h26" stroke="#9A9A9A" strokeWidth="3" />
      {/* 아직 안 산 붓: 쇠붙이 위에 금색 자물쇠 */}
      {!brush.owned && (
        <g aria-hidden="true">
          <path d="M-5.5 184v-5a5.5 5.5 0 0 1 11 0v5" fill="none" stroke={LINE} strokeWidth="6" strokeLinecap="round" />
          <path d="M-5.5 184v-5a5.5 5.5 0 0 1 11 0v5" fill="none" stroke="#C9CED6" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="-10" y="182" width="20" height="15" rx="3" fill="#FFD23F" stroke={LINE} strokeWidth="2.5" />
          <circle cx="0" cy="188" r="2.2" fill={LINE} />
          <path d="M0 189v4.5" stroke={LINE} strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {/* 머리: 그리기에서 칠해지는 무늬 그대로 */}
      <g clipPath={`url(#${clipId})`}>
        <rect x="-38" y="194" width="72" height="114" fill="#FFFFFF" />
        <rect x="-38" y="194" width="72" height="114" fill={`url(#${patternId})`} />
      </g>
      <path d={HEAD_PATH} fill="none" stroke={selected ? "#FFD23F" : LINE} strokeWidth={selected ? 7 : 5} strokeLinejoin="round" />
      <path d="M-18 222C-22 240-18 258-8 272M18 214C22 232 18 252 10 266" fill="none" stroke={LINE} strokeWidth="3" strokeLinecap="round" opacity="0.45" />
    </g>
  );
}

/** 붓 옆 이름표 글자 크기·높이 */
const TIP_SIZE = 20;
const TIP_H = 40;

let measureCtx: CanvasRenderingContext2D | null = null;
/** 이름표 글꼴로 쓴 글자 폭 */
function textWidth(text: string, size: number, weight: number) {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * size;
  measureCtx.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`;
  return measureCtx.measureText(text).width;
}

type PageTurn = { label: string; onClick: () => void };

/** 상자 옆 넘기기 버튼: 상자 오른쪽 위 종류 표시("무늬 2 / 3")와 같은 모양의 알약 버튼에 "이전" / "다음" */
function PageButton({ dir, turn }: { dir: "prev" | "next"; turn: PageTurn }) {
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      turn.onClick();
    }
  };
  // 상자 옆면에서 15쯤 떨어진 곳, 상자 높이 가운데쯤 (오른쪽 옆면은 그 높이에서 x≈953, 왼쪽은 x≈47).
  // "종류 고르기" 버튼만큼 눈에 띄게 크게 그리고, 양옆 버튼 자리(90) 안에 들어가게 둔다
  const w = 116;
  const h = 52;
  const x = dir === "next" ? 968 : 32 - w;
  const y = 172;
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={turn.label}
      onClick={turn.onClick}
      onKeyDown={onKey}
      className="group cursor-pointer outline-none"
    >
      <title>{turn.label}</title>
      <rect x={x} y={y} width={w} height={h} rx={h / 2} fill="#2A1C17" fillOpacity="0.85" stroke="#F3E2C4" strokeWidth="3.5" className="transition-colors group-hover:stroke-[#FFD23F] group-focus-visible:stroke-[#FFD23F]" />
      <text x={x + w / 2} y={y + h / 2 + 8} textAnchor="middle" fontSize="23" fontWeight="900" fill="#FFF8EC" className="pointer-events-none">
        {dir === "next" ? "다음 ›" : "‹ 이전"}
      </text>
    </g>
  );
}

/** 상자 안에서 붓 머리 가운데가 놓이는 높이와, 손잡이가 모두 향하는 상자 위쪽 먼 한 점 (부채꼴로 퍼지게 한다) */
const HEAD_Y = 300;
const PIVOT = { x: 500, y: -520 };
/** 넘길 때 나간 붓을 치우기까지의 시간(ms): index.css 의 brush-train 애니메이션(0.65초)보다 조금 길게 */
const LEAVE_MS = 750;

/** 붓들이 상자 안에 놓이는 자리: 가로 위치 x, 손잡이 끝 (ox, oy), 기울기 */
function placeBrushes(brushes: SpecialBrush[], slots?: number) {
  const n = brushes.length;
  const gap = 780 / Math.max(1, (slots ?? n) - 1);
  return brushes.map((b, i) => {
    const x = 500 + (i - (n - 1) / 2) * gap;
    const dx = x - PIVOT.x;
    const dy = HEAD_Y - PIVOT.y;
    const len = Math.hypot(dx, dy);
    return { b, i, x, ox: x - (dx / len) * HEAD_CENTER, oy: HEAD_Y - (dy / len) * HEAD_CENTER, angle: (-Math.atan2(dx, dy) * 180) / Math.PI };
  });
}

/** 붓 옆에 뜨는 이름표: 상자 왼쪽 절반의 붓은 오른쪽에, 오른쪽 절반의 붓은 왼쪽에 띄워 상자 밖으로 나가지 않는다 */
function BrushTip({ brush, x }: { brush: SpecialBrush; x: number }) {
  const status = brush.owned ? "보유" : `${brush.price}셀`;
  const nameW = textWidth(brush.name, TIP_SIZE, 900);
  const statusW = textWidth(status, TIP_SIZE - 3, 800);
  const w = nameW + statusW + 44;
  const right = x <= 500;
  // 붓 머리(올라간 자리) 옆, 머리 가장자리에서 조금 띄운다
  const y = HEAD_Y - 16 - TIP_H / 2;
  const left = right ? x + 44 : x - 44 - w;
  const mid = y + TIP_H / 2;
  const arrow = right ? `M${left + 2} ${mid - 8}l-12 8 12 8Z` : `M${left + w - 2} ${mid - 8}l12 8-12 8Z`;
  return (
    <g className="brush-tip-pop pointer-events-none" style={{ "--tip-origin": right ? "left center" : "right center" } as CSSProperties} aria-hidden="true">
      <rect x={left} y={y} width={w} height={TIP_H} rx={TIP_H / 2} fill="#2A1C17" stroke="#F3E2C4" strokeWidth="2.5" />
      <path d={arrow} fill="#2A1C17" stroke="#F3E2C4" strokeWidth="2.5" strokeLinejoin="round" />
      {/* 화살표와 몸통이 닿는 자리의 테두리를 덮어 한 덩어리로 보이게 한다 */}
      <path d={right ? `M${left + 2.5} ${mid - 6}v12` : `M${left + w - 2.5} ${mid - 6}v12`} stroke="#2A1C17" strokeWidth="4" />
      <text x={left + 18} y={mid + 7} fontSize={TIP_SIZE} fontWeight="900" fill="#FFF8EC">
        {brush.name}
        <tspan dx="8" fontSize={TIP_SIZE - 3} fontWeight="800" fill={brush.owned ? "#9BD96A" : "#FFD23F"}>
          {status}
        </tspan>
      </text>
    </g>
  );
}

/** 상자를 넘길 때 막 빠져나가는 붓들 */
type Leaving = { key: string; brushes: SpecialBrush[]; dir: 1 | -1 };

/** 브러쉬 상자: 사다리꼴 상자 안에 붓이 부채꼴로 놓인다. 이름표는 없고, 붓에 마우스를 올리면 붓 옆에 이름·가격이 뜬다.
 *  slots 를 주면 붓이 그보다 적어도 같은 간격으로 가운데에 모아 놓는다 (상자마다 붓 간격이 같게).
 *  prev·next 를 주면 상자 옆에 조금 떨어뜨려 "이전" / "다음" 버튼을 그린다.
 *  turnKey 가 바뀌면(상자를 넘기면) 원래 붓과 새 붓이 한 줄로 이어져 한쪽으로 밀려간다 (dir 1: 다음 상자라 왼쪽으로, -1: 이전 상자라 오른쪽으로) */
export function BrushBox({ brushes, slots, selected, onPick, prev, next, turnKey, dir = 1, className }: {
  brushes: SpecialBrush[];
  slots?: number;
  selected: string | null;
  onPick: (b: SpecialBrush) => void;
  prev?: PageTurn;
  next?: PageTurn;
  turnKey?: string;
  dir?: 1 | -1;
  className?: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  // 넘기기 전 붓들을 잠깐 남겨 두고 빠져나가게 한다. 새 붓은 넘긴 뒤에만 미끄러져 들어온다 (처음 열 때는 그냥 놓여 있다)
  const last = useRef({ key: turnKey, brushes });
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const [entered, setEntered] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  useLayoutEffect(() => {
    const before = last.current;
    if (turnKey !== undefined && before.key !== undefined && before.key !== turnKey) {
      setLeaving({ key: before.key, brushes: before.brushes, dir });
      setEntered({ key: turnKey, dir });
      setHover(null);
    }
    // dir 은 turnKey 와 함께 바뀌므로 turnKey 만 본다
  }, [turnKey]);
  // 위 효과가 넘기기 전 붓을 읽은 다음에 지금 붓을 기억해 둔다 (선언 순서대로 실행된다)
  useLayoutEffect(() => {
    last.current = { key: turnKey, brushes };
  });
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(null), LEAVE_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  // 이 상자 그림의 한 단위가 화면에서 몇 CSS 픽셀인지 재서, 붓 머리 무늬를 그리기 화면과 같은 크기로 깐다
  const svgRef = useRef<SVGSVGElement>(null);
  const [pxPerUnit, setPxPerUnit] = useState(1);
  useLayoutEffect(() => {
    const svg = svgRef.current!;
    const measure = () => {
      const { width, height } = svg.getBoundingClientRect();
      // viewBox 1180×381 을 비율 그대로 칸 안에 넣는다 (meet)
      const scale = Math.min(width / 1180, height / 381);
      if (scale > 0) setPxPerUnit(scale);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const unit = drawScreenScale() / pxPerUnit;

  const shown = placeBrushes(brushes, slots);
  const gone = leaving ? placeBrushes(leaving.brushes, slots) : [];
  const n = shown.length;
  const enterDir = entered && entered.key === turnKey ? entered.dir : null;
  const tip = shown.find((p) => p.b.slug === hover);
  // 한 줄로 이었을 때 원래 붓 줄과 새 붓 줄 사이 거리: 붓 간격 그대로 이어지게 (자리 수 × 붓 간격)
  const slotCount = slots ?? Math.max(n, leaving?.brushes.length ?? 0);
  const trainGap = (780 / Math.max(1, slotCount - 1)) * slotCount;
  // 움직이는 동안 붓 머리가 가는 쪽 반대로 쳐진다 (다음: 왼쪽으로 가니 머리가 오른쪽으로)
  const sway = enterDir ? ({ "--tilt": `${-enterDir * 9}deg` } as CSSProperties) : undefined;

  return (
    // 양옆에 이전·다음 버튼 자리(90)를 늘 비워 두어, 상자를 넘겨도 상자 크기와 자리가 그대로다.
    // 위쪽은 상자 테두리 바깥선(y=23)에서 잘라, 칸 맨 위에 두면 상자가 카운터 윗모서리에 딱 붙는다 (칸이 남아도 위에 붙인다)
    <svg ref={svgRef} viewBox="-90 23 1180 381" preserveAspectRatio="xMidYMin meet" className={className} role="group" aria-label="특수 브러쉬 상자">
      <defs>
        {/* 넘길 때 붓이 상자 옆벽 안쪽에서만 보이게 자른다 (위쪽은 손잡이가 올라와도 잘리지 않게 넉넉히) */}
        <clipPath id="brush-box-inside">
          <path d="M104 -40H896L966 362H34Z" />
        </clipPath>
      </defs>
      {prev && <PageButton dir="prev" turn={prev} />}
      {next && <PageButton dir="next" turn={next} />}
      {/* 상자 */}
      <path d="M80 26H920L986 366H14Z" fill={WOOD_DARK} stroke={LINE} strokeWidth="6" strokeLinejoin="round" />
      <path d="M98 42H902L960 352H40Z" fill="#9E2433" />
      <path d="M98 42H902L912 96H88Z" fill="#000000" opacity="0.18" />
      <g clipPath={leaving ? "url(#brush-box-inside)" : undefined}>
        {/* 원래 붓과 새 붓을 한 줄로 이어 붙여(붓 간격 그대로) 한꺼번에 민다. 다음 상자면 왼쪽으로, 이전 상자면 오른쪽으로 */}
        <g
          key={`train-${turnKey}`}
          className={enterDir ? "brush-train" : undefined}
          style={enterDir ? ({ "--slide": `${enterDir * trainGap}px` } as CSSProperties) : undefined}
        >
          {leaving &&
            gone.map(({ b, ox, oy, angle }) => (
              <g key={`${leaving.key}-${b.slug}`} transform={`translate(${-leaving.dir * trainGap} 0)`} className="pointer-events-none">
                <g className="brush-sway" style={sway}>
                  <g transform={`translate(${ox} ${oy}) rotate(${angle})`}>
                    <Brush brush={b} selected={false} onPick={() => {}} onHover={() => {}} unit={unit} angle={angle} />
                  </g>
                </g>
              </g>
            ))}
          {shown.map(({ b, ox, oy, angle }) => (
            <g key={`${turnKey}-${b.slug}`} className={enterDir ? "brush-sway" : undefined} style={enterDir ? sway : undefined}>
              <g transform={`translate(${ox} ${oy}) rotate(${angle})`}>
                <Brush brush={b} selected={selected === b.slug} onPick={() => onPick(b)} onHover={(on) => setHover((h) => (on ? b.slug : h === b.slug ? null : h))} unit={unit} angle={angle} />
              </g>
            </g>
          ))}
        </g>
      </g>
      {/* 앞판 */}
      <rect x="6" y="362" width="988" height="34" rx="6" fill={WOOD} stroke={LINE} strokeWidth="6" />
      <path d="M20 372H980" stroke={WOOD_LIGHT} strokeWidth="4" />
      {/* 붓 옆 이름표: 다른 붓보다 위에 보이도록 맨 나중에 그린다 */}
      {tip && <BrushTip key={tip.b.slug} brush={tip.b} x={tip.x} />}
    </svg>
  );
}
