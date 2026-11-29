// 그리기 화면 오른쪽 도구 패널: 왼쪽 도구 막대에서 고른 도구의 설정이 늘 펼쳐져 있다.
//   맨 위: 굵기 조절 바 (펜·브러쉬·특수 브러쉬·지우개)
//   브러쉬·채우기: 모든 색 / 방금 쓴 색
//   특수 브러쉬: 붓 모양 목록 (오른쪽 모서리에서 머리가 왼쪽을 보고, 고른 붓이 왼쪽으로 쏙 나온다). 색은 브러쉬에서 고른 색을 쓴다.
//     붓 왼쪽에는 이름 대신 그 무늬로 칠한 물결을 그리고, 이름은 마우스를 올렸을 때 마우스 옆에 띄운다
//     상점에서 새로 산 붓은 그 붓 앞과 그 종류 제목에 NEW 가 붙고, 그 붓을 고르면 사라진다 (lib/specialBrushes.ts)
//     종류(무늬·반짝이·사이버틱…) 제목을 누르면 그 묶음을 접고 편다 (처음엔 모두 접힘, 편 묶음은 브라우저에 기억)
//     안 산 붓은 🔒 가격이 붙고, 누르면 상점(#/shop)으로 간다. 상점에서 나오면 이 그리기 화면으로 돌아온다
//   스포이드: 굵기·색 대신 "원하는 색깔에 찍어 보세요" 안내만 보여 준다 (색을 가져오면 바로 브러쉬로 바뀐다)
// 특수 브러쉬 목록·구매: lib/specialBrushes.ts → GET/POST /api/brushes
import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BRUSH_CATEGORIES } from "../../lib/api";
import { patternFor, useBrushTextures } from "../../lib/drawing/brushPatterns";
import { comboText } from "../../lib/drawing/shortcuts";
import { clearNewBrush, useNewBrushes, useSpecialBrushes } from "../../lib/specialBrushes";
import { currentPath, navigate } from "../../router";
import { Kbd } from "../toolbar";
import { BASIC_COLORS, BRUSH_MAX_SIZE, type DrawingTools } from "./useDrawingTools";

const BRUSH_W = 168;
const BRUSH_H = 40;

/** 붓 그림: 왼쪽 나무 손잡이, 가운데 쇠 테, 오른쪽을 향한 붓털(무늬로 칠함). 화면에는 BrushArt 가 좌우를 뒤집어 보여 준다 */
function drawBrush(ctx: CanvasRenderingContext2D, slug: string, color: string) {
  const cy = BRUSH_H / 2;
  ctx.clearRect(0, 0, BRUSH_W, BRUSH_H);

  // 손잡이: 끝은 둥글고 쇠 테 쪽으로 갈수록 굵어진다
  const wood = ctx.createLinearGradient(0, cy - 7, 0, cy + 7);
  wood.addColorStop(0, "#e7b47a");
  wood.addColorStop(1, "#a96a35");
  ctx.beginPath();
  ctx.moveTo(9, cy - 3.5);
  ctx.lineTo(88, cy - 6.5);
  ctx.lineTo(88, cy + 6.5);
  ctx.lineTo(9, cy + 3.5);
  ctx.quadraticCurveTo(1, cy, 9, cy - 3.5);
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.strokeStyle = "rgba(90,50,20,0.35)";
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(12, cy - 1.6);
  ctx.lineTo(86, cy - 4);
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 붓털: 쇠 테에서 나와 살짝 부풀었다가 오른쪽 끝에서 뾰족해진다
  const bristles = new Path2D();
  bristles.moveTo(104, cy - 8);
  bristles.bezierCurveTo(124, cy - 13, 148, cy - 9, BRUSH_W - 3, cy);
  bristles.bezierCurveTo(148, cy + 9, 124, cy + 13, 104, cy + 8);
  bristles.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill(bristles);
  ctx.fillStyle = patternFor(ctx, slug, color, 0.8, true);
  ctx.fill(bristles);
  ctx.save();
  ctx.clip(bristles);
  ctx.strokeStyle = "rgba(0,0,0,0.12)";
  ctx.lineWidth = 0.8;
  for (const dy of [-5, -2, 1, 4]) {
    ctx.beginPath();
    ctx.moveTo(106, cy + dy * 1.3);
    ctx.quadraticCurveTo(136, cy + dy * 1.1, BRUSH_W - 6, cy + dy * 0.2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(0,0,0,0.22)";
  ctx.lineWidth = 0.8;
  ctx.stroke(bristles);

  // 쇠 테
  const metal = ctx.createLinearGradient(0, cy - 9, 0, cy + 9);
  metal.addColorStop(0, "#f4f6f8");
  metal.addColorStop(0.5, "#c3cad2");
  metal.addColorStop(1, "#8d97a3");
  ctx.beginPath();
  ctx.roundRect(86, cy - 9, 21, 18, 3);
  ctx.fillStyle = metal;
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.2)";
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  for (const x of [91, 95]) {
    ctx.beginPath();
    ctx.moveTo(x, cy - 9);
    ctx.lineTo(x, cy + 9);
    ctx.stroke();
  }
}

function BrushArt({ slug, color }: { slug: string; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const texturesLoaded = useBrushTextures();
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    // 좌우를 뒤집어 그린다: 손잡이가 오른쪽, 붓털 머리가 왼쪽을 본다
    ctx.setTransform(-2, 0, 0, 2, BRUSH_W * 2, 0);
    drawBrush(ctx, slug, color);
  }, [slug, color, texturesLoaded]);
  return <canvas ref={ref} width={BRUSH_W * 2} height={BRUSH_H * 2} style={{ width: BRUSH_W, height: BRUSH_H }} aria-hidden="true" />;
}

const WAVE_W = 64;
const WAVE_H = 30;

/** 붓 이름 대신 보여 주는 물결 한 줄: 그 붓의 무늬로 칠해서 어떤 붓인지 한눈에 알아보게 한다 */
function WaveSwatch({ slug, color }: { slug: string; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const texturesLoaded = useBrushTextures();
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, WAVE_W * 2, WAVE_H * 2);
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const wave = new Path2D();
    const pad = 9;
    const amp = 4.5;
    for (let x = pad; x <= WAVE_W - pad; x += 1) {
      const y = WAVE_H / 2 + Math.sin(((x - pad) / (WAVE_W - pad * 2)) * Math.PI * 3) * amp;
      if (x === pad) wave.moveTo(x, y);
      else wave.lineTo(x, y);
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 16;
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.stroke(wave);
    ctx.lineWidth = 15;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke(wave);
    ctx.strokeStyle = patternFor(ctx, slug, color, 0.5, true);
    ctx.stroke(wave);
  }, [slug, color, texturesLoaded]);
  return <canvas ref={ref} width={WAVE_W * 2} height={WAVE_H * 2} className="shrink-0" style={{ width: WAVE_W, height: WAVE_H }} aria-hidden="true" />;
}

type Tip = { text: string; x: number; y: number };

/** 새로 산 붓 표시 */
function NewBadge({ className = "" }: { className?: string }) {
  return <span className={`rounded-full bg-[#E23B3B] px-1.5 text-[9px] font-black leading-4 tracking-wide text-white ${className}`}>NEW</span>;
}

/** 마우스 옆에 붙어 다니는 붓 이름표. 패널의 transform 에 끌려가지 않도록 body 에 띄운다 */
function CursorTip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return createPortal(
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-xs font-black text-white shadow-lg"
      style={{ left: tip.x + 14, top: tip.y + 16 }}
    >
      {tip.text}
    </div>,
    document.body,
  );
}

export function Section({ title, sub, action, children }: { title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-5 first:mt-0">
      <h3 className="mb-2 flex items-center justify-between gap-2 text-sm font-extrabold">
        <span>
          {title}
          {sub && <span className="ml-1 text-xs font-bold text-ink-muted">· {sub}</span>}
        </span>
        {action}
      </h3>
      {children}
    </section>
  );
}

/** 동그란 색 버튼. 고른 색은 진한 테두리 */
export function Swatch({ color, name, selected, onPick }: { color: string; name: string; selected: boolean; onPick: (c: string) => void }) {
  return (
    <button
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={selected}
      onClick={() => onPick(color)}
      className={`h-8 w-8 rounded-full transition-transform hover:scale-110 ${selected ? "ring-2 ring-ink ring-offset-2" : "border border-black/10"}`}
      style={{ background: color }}
    />
  );
}

const sameColor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** 모든 색 · 방금 쓴 색 */
function ColorSections({ tools }: { tools: DrawingTools }) {
  const { paintColor, setPaintColor, recentColors } = tools;
  return (
    <>
      <Section title="모든 색">
        <div className="grid grid-cols-6 gap-2">
          {BASIC_COLORS.map((c) => (
            <Swatch key={c.color} color={c.color} name={c.name} selected={sameColor(paintColor, c.color)} onPick={setPaintColor} />
          ))}
        </div>
        <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-bold text-ink-muted">
          <input type="color" value={paintColor} onChange={(e) => setPaintColor(e.target.value)} className="h-7 w-7 cursor-pointer rounded-full" />
          다른 색 고르기
        </label>
      </Section>
      <Section title="방금 쓴 색">
        {recentColors.length ? (
          <div className="flex flex-wrap gap-2">
            {recentColors.map((c) => (
              <Swatch key={c} color={c} name={c} selected={sameColor(paintColor, c)} onPick={setPaintColor} />
            ))}
          </div>
        ) : (
          <p className="text-xs font-medium text-ink-muted">색을 칠하면 여기에 모여요.</p>
        )}
      </Section>
    </>
  );
}

/** 굵기 미리보기 점을 특수 브러쉬 무늬로 칠한 것 */
function PatternDot({ slug, color, size }: { slug: string; color: string; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const texturesLoaded = useBrushTextures();
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.fillStyle = patternFor(ctx, slug, color, 0.5, true);
    ctx.fill();
  }, [slug, color, size, texturesLoaded]);
  return (
    <canvas
      ref={ref}
      width={Math.ceil(size * 2)}
      height={Math.ceil(size * 2)}
      className="block rounded-full"
      style={{ width: size, height: size, outline: "1px solid rgb(0 0 0 / 0.15)" }}
      aria-hidden="true"
    />
  );
}

function SizeSection({ tools }: { tools: DrawingTools }) {
  const { size, sizeMin, sizeMax, erase, painting, keys } = tools;
  // 미리보기 점: 굵기 범위 안에서의 위치를 6~34px 로 보여 준다
  const dot = 6 + ((size - sizeMin) / Math.max(1, sizeMax - sizeMin)) * 28;
  return (
    <Section title="굵기">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-soft">
          {/* 특수 브러쉬는 고른 무늬로, 나머지는 칠할 색으로 보여 준다 */}
          {tools.tool === "special" && tools.special ? (
            <PatternDot slug={tools.special} color={tools.paintColor} size={dot} />
          ) : (
            <span
              className="block rounded-full"
              style={{ width: dot, height: dot, background: erase ? "#ffffff" : painting ? tools.paintColor : "#363636", outline: "1px solid rgb(0 0 0 / 0.15)" }}
            />
          )}
        </span>
        <input
          type="range"
          min={sizeMin}
          max={sizeMax}
          value={size}
          aria-label="굵기"
          onChange={(e) => tools.setSize(Number(e.target.value))}
          className="min-w-0 flex-1 accent-sky-deep"
        />
        <span className="w-7 text-right text-sm font-black tabular-nums">{size}</span>
      </div>
      <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-ink-muted">
        <Kbd>{comboText(keys.sizeDown)}</Kbd>
        <Kbd>{comboText(keys.sizeUp)}</Kbd> 로도 바꿀 수 있어요
      </p>
      {tools.tool === "pen" && sizeMax < BRUSH_MAX_SIZE && (
        <p className="mt-1 text-xs font-medium text-ink-muted">흰 선 두께에 맞춰 펜은 {sizeMax}까지만 굵게 할 수 있어요.</p>
      )}
    </Section>
  );
}

/** 상점(#/shop)으로 간다. 상점에서 나오면 지금 그리던 화면으로 돌아와 그리던 그림을 바로 이어 그린다 (from, brush 는 ShopPage 가 읽는다) */
function goToShop(slug?: string) {
  const params = new URLSearchParams({ from: currentPath() });
  if (slug) params.set("brush", slug);
  navigate(`/shop?${params}`);
}

/** 펼쳐 둔 종류 묶음들 (localStorage, ["owned:sparkle", ...] 꼴의 JSON). 처음에는 모두 접혀 있고, 구매한 붓·안 산 붓 묶음마다 따로 편다 */
const EXPANDED_KEY = "drawing.specialBrushExpanded";

function readExpanded(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function SpecialBrushes({ tools }: { tools: DrawingTools }) {
  const specials = useSpecialBrushes(true);
  const { special, paintColor } = tools;
  // 상점에서 새로 산 붓 (NEW 표시). 그 붓을 고르면 NEW 가 사라진다
  const newSlugs = useNewBrushes();
  const isNew = (b: { slug: string; owned: boolean }) => b.owned && newSlugs.includes(b.slug);
  const pickSpecial = (slug: string) => {
    clearNewBrush(slug);
    tools.pickSpecial(slug);
  };
  // 종류(무늬·반짝이·사이버틱…) 묶음마다 접기·펴기. 처음에는 모두 접혀 있고, 편 묶음을 브라우저에 기억한다
  const [expanded, setExpanded] = useState(readExpanded);
  const toggleGroup = (key: string) => {
    setTip(null);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      localStorage.setItem(EXPANDED_KEY, JSON.stringify([...next]));
      return next;
    });
  };
  // 붓에 마우스를 올리면 마우스 옆에 이름을 띄운다 (목록에는 이름 대신 물결 무늬만 있다)
  const [tip, setTip] = useState<Tip | null>(null);
  const tipFor = (text: string) => ({
    onMouseEnter: (e: React.MouseEvent) => setTip({ text, x: e.clientX, y: e.clientY }),
    onMouseMove: (e: React.MouseEvent) => setTip({ text, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setTip(null),
  });
  // 산 붓을 맨 위에, 안 산 붓을 그 아래에 모은다 (각 묶음 안에서는 원래 종류 순서 그대로)
  const sorted = specials.brushes ? [...specials.brushes.filter((b) => b.owned), ...specials.brushes.filter((b) => !b.owned)] : [];
  const recent = tools.recentSpecials.flatMap((slug) => specials.brushes?.find((b) => b.slug === slug && b.owned) ?? []);

  return (
    <Section title="특수 브러쉬">
      {specials.error && <p className="text-xs font-bold text-red-600">{specials.error}</p>}
      {!specials.brushes && !specials.error && <p className="text-xs font-medium text-ink-muted">불러오는 중…</p>}
      {/* 방금 쓴 브러쉬: 일반 브러쉬의 "방금 쓴 색"처럼 최근에 칠한 무늬 5개를 동그라미로 보여 준다 (지금 가진 붓만) */}
      {specials.brushes && (
        <div className="mb-3">
          <p className="mb-1.5 text-xs font-extrabold">방금 쓴 브러쉬</p>
          {recent.length ? (
            <div className="flex flex-wrap gap-2">
              {recent.map((b) => (
                <button
                  key={b.slug}
                  type="button"
                  aria-label={b.name}
                  {...tipFor(b.name)}
                  aria-pressed={special === b.slug}
                  onClick={() => pickSpecial(b.slug)}
                  className={`rounded-full transition-transform hover:scale-110 ${special === b.slug ? "ring-2 ring-ink ring-offset-2" : ""}`}
                >
                  <PatternDot slug={b.slug} color={paintColor} size={32} />
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs font-medium text-ink-muted">특수 브러쉬로 칠하면 여기에 모여요.</p>
          )}
        </div>
      )}
      {/* 붓은 패널 오른쪽 모서리에서 시작해 머리가 왼쪽을 본다. 고른 붓은 왼쪽으로 쏙 나오고, 나머지는 오른쪽 모서리 밖으로 조금 들어가 있다.
          안 산 붓을 누르면 상점으로 가서 그 붓을 보여 준다 */}
      <div id="special-brush-list" className="-mr-4 flex flex-col overflow-x-hidden">
        {sorted.map((b, i, list) => {
          const active = special === b.slug;
          // 산 붓·안 산 붓 묶음이 바뀌는 자리에 큰 제목을, 그 안에서 종류(무늬·반짝이·사이버틱·삼색반짝이)가 바뀌는 자리에 작은 제목을 붙인다
          const prev = list[i - 1];
          const newOwnership = !prev || prev.owned !== b.owned;
          const kind = newOwnership || prev.category !== b.category ? BRUSH_CATEGORIES.find((c) => c.id === b.category)?.label : null;
          const groupKey = `${b.owned ? "owned" : "locked"}:${b.category}`;
          const groupClosed = !expanded.has(groupKey);
          const group = kind ? list.filter((x) => x.owned === b.owned && x.category === b.category) : [];
          return (
            <Fragment key={b.slug}>
            {newOwnership && (
              <p className={`mr-4 border-b border-sky-deep/20 pb-1 text-xs font-black text-ink ${i === 0 ? "" : "mt-4"}`}>
                {b.owned ? "✅ 구매한 브러쉬" : "🔒 구매하지 않은 브러쉬"}
              </p>
            )}
            {kind && (
              <button
                type="button"
                onClick={() => toggleGroup(groupKey)}
                aria-expanded={!groupClosed}
                className="mb-0.5 mr-4 mt-2 flex items-center gap-1 rounded-md py-0.5 text-left text-[11px] font-black text-sky-deep hover:bg-sky-soft"
              >
                <span className={`inline-block w-3 text-center transition-transform duration-200 ${groupClosed ? "-rotate-90" : ""}`} aria-hidden="true">
                  ▾
                </span>
                {kind}
                <span className="font-bold text-ink-muted">({group.length})</span>
                {/* 이 종류에 새로 산 붓이 있으면 NEW */}
                {group.some(isNew) && <NewBadge />}
                {/* 접힌 묶음 안에 지금 고른 붓이 있으면 알려 준다 */}
                {groupClosed && group.some((x) => x.slug === special) && <span className="ml-auto rounded-full bg-sky-haze px-1.5 text-[10px] text-sky-deep">고른 붓</span>}
              </button>
            )}
            {!groupClosed && (
            <button
              type="button"
              onClick={() => (b.owned ? pickSpecial(b.slug) : goToShop(b.slug))}
              aria-label={b.owned ? b.name : `${b.name}, 상점에서 ${b.price}셀로 사기`}
              {...tipFor(b.owned ? b.name : `${b.name} · 🔒 ${b.price}셀`)}
              aria-pressed={active}
              className={`relative flex items-center justify-between rounded-l-xl py-0.5 pl-1 transition-transform duration-200 ${
                active ? "translate-x-0 bg-sky-haze/70" : "translate-x-6 hover:translate-x-3"
              }`}
            >
              <WaveSwatch slug={b.slug} color={paintColor} />
              {/* 새로 산 붓: 붓 앞(물결 왼쪽 끝)에 NEW */}
              {isNew(b) && <NewBadge className="absolute -left-0.5 top-1/2 -translate-y-1/2 ring-2 ring-white" />}
              <BrushArt slug={b.slug} color={paintColor} />
              {!b.owned && (
                <span className="absolute right-9 top-1/2 -translate-y-1/2 rounded-full bg-white/95 px-1.5 text-[10px] font-black text-ink shadow-sm">🔒 {b.price}</span>
              )}
            </button>
            )}
            </Fragment>
          );
        })}
      </div>
      <button type="button" onClick={() => goToShop()} className="mt-3 w-full rounded-full bg-sun py-2 text-sm font-black text-ink shadow-sm hover:brightness-95">
        🛍️ 상점에서 브러쉬 사기
      </button>
      <CursorTip tip={tip} />
    </Section>
  );
}

/** 오른쪽 도구 패널. 지금 고른 도구에 맞는 설정만 보여 준다 */
export function ToolPanel({ tools }: { tools: DrawingTools }) {
  const { tool } = tools;
  return (
    <div className="text-ink">
      {tool !== "fill" && tool !== "picker" && <SizeSection tools={tools} />}
      {tool === "pen" && <p className="mt-3 text-xs font-medium leading-relaxed text-ink-muted">펜은 검정색으로 흰 선을 따라 그려요. 색은 채우기나 브러쉬로 칠해요.</p>}
      {tool === "eraser" && <p className="mt-3 text-xs font-medium leading-relaxed text-ink-muted">펜 선과 칠한 색을 지워요. 색은 처음 댄 칸 안에서만 지워져요.</p>}
      {tool === "fill" && <p className="mb-4 rounded-2xl bg-sky-soft p-3 text-xs font-bold leading-relaxed">🪣 칸을 한 번 누르면 칸 전체가 고른 색으로 칠해져요.</p>}
      {tool === "special" && <SpecialBrushes tools={tools} />}
      {tool === "picker" && (
        <p className="rounded-2xl bg-sky-soft p-3 text-sm font-bold leading-relaxed">💧 원하는 색깔에 스포이드를 찍어 보세요. 찍은 색으로 바로 브러쉬를 쓸 수 있어요.</p>
      )}
      {(tool === "fill" || tool === "brush") && <ColorSections tools={tools} />}
    </div>
  );
}
