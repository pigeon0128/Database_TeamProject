// 기프트샵 (#/shop). 메인 화면 오른쪽 아래 상점 그림을 누르면 온다.
// 화면 가운데 선을 기준으로 위에는 점원 캐릭터와 말풍선(뒤에 선물 가게 벽장 그림), 아래 나무 카운터 위에는 물건을 사는 칸이 있다.
//   첫 화면: 왼쪽 인사말 칸 + 오른쪽 메뉴 "1. 특수 브러쉬"
//   특수 브러쉬를 누르면 오른쪽 메뉴가 종류 4개(무늬 / 반짝이 / 사이버틱 / 삼색반짝이)로 바뀐다.
//   종류를 고르면 아래 칸이 왼쪽으로 밀려 나가고, 그 종류의 브러쉬 상자가 오른쪽에서 들어온다.
//   상자에는 붓이 10개씩 담기고, 상자 옆의 "이전" / "다음" 버튼으로 그 종류의 이전·다음 붓 10개를 본다.
//   붓 아래 이름표는 없고, 붓에 마우스를 올리면 붓 옆에 이름·가격이 뜬다. 넘기면 붓 줄이 한쪽으로 밀려가며 바뀐다 (ShopArt.tsx).
//   붓을 누르면 말풍선이 가격을 알려 주고 거기서 산다 (lib/specialBrushes.ts → POST /api/brushes/<slug>/purchase).
//   말풍선의 "체험해보기"를 누르면 말풍선이 캐릭터 왼쪽으로 옮겨 가고, 이젤 캔버스가 오른쪽에서 말풍선 자리로 들어와 그 붓으로 그려 볼 수 있다.
//   캔버스는 카운터 뒤 이젤에 얹혀 있어 아랫부분이 카운터에 가린다.
//   캔버스의 "뒤로"나 다른 붓을 누르면 캔버스는 오른쪽 화면 밖으로 돌아가고, 말풍선은 다시 오른쪽으로 돌아온다.
//   그리기 화면의 특수 브러쉬에서 오면(#/shop?from=<그리던 화면>&brush=<붓>) 브러쉬 상자와 그 붓부터 보여 주고,
//   "그리기로 돌아가기"를 누르면 그리던 화면으로 돌아가 그림을 이어 그린다. 고른 붓을 가지고 있으면 그 붓을 쥐여 보낸다.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BRUSH_CATEGORIES, type BrushCategory, type SpecialBrush } from "../lib/api";
import { useSpecialBrushes } from "../lib/specialBrushes";
import { isAppPath, navigate, queryParam } from "../router";
import { BrushBox, CounterBackdrop } from "../components/shop/ShopArt";
import { ShopWall } from "../components/shop/ShopWall";
import EaselCanvas from "../components/shop/EaselCanvas";

const GREETING = "무슨 상품을 찾고 있어요?";
const PICK_KIND = "어떤 브러쉬가 좋아요? 종류를 골라 보세요!";
/** 상자 하나에 담는 붓 수 */
const PER_BOX = 10;
const categoryLabel = (id: BrushCategory) => BRUSH_CATEGORIES.find((c) => c.id === id)?.label ?? id;

/** 말풍선. brush 가 있으면 "체험해보기" 버튼을, buy 면 사기·그만두기 버튼도 붙인다 */
type Bubble = { text: string; brush?: SpecialBrush; buy?: boolean };

/** 고른 붓에 대해 점원이 하는 말 */
const brushBubble = (b: SpecialBrush): Bubble =>
  b.owned ? { text: `${b.name} 브러쉬는 이미 가지고 있어요. 그리기에서 써 보세요!`, brush: b } : { text: `${b.name} 브러쉬는 ${b.price}셀이에요. 살까요?`, brush: b, buy: true };

/** 말풍선 테두리 굵기·색 */
const BUBBLE_STROKE = 4;
const BUBBLE_INK = "#2B1A1A";
/** 꼬리가 몸통 밖으로 나오는 길이와 꼬리 뿌리 높이 (px) */
const TAIL_OUT = 18;
const TAIL_BASE = 26;

/**
 * 말풍선 몸통과 꼬리를 한 줄로 이은 테두리 (w×h 칸에 맞춘다. 꼬리는 왼쪽 아래에서 캐릭터 쪽으로 나온다).
 * 몸통 모서리는 칸이 낮으면 덜 둥글게 해서, 한 줄짜리 짧은 말에서도 꼬리가 반듯한 옆면에 붙는다.
 */
function bubblePath(w: number, h: number) {
  const inset = BUBBLE_STROKE / 2;
  const x0 = inset;
  const y0 = inset;
  const x1 = w - inset;
  const y1 = h - inset;
  const r = Math.min(28, (y1 - y0) * 0.3);
  const base = Math.min(TAIL_BASE, y1 - y0 - 2 * r);
  const tailBottom = y1 - r;
  const tailTop = tailBottom - base;
  const tipY = tailBottom - base * 0.25;
  return [
    `M${x0 + r} ${y0}`,
    `H${x1 - r}`,
    `A${r} ${r} 0 0 1 ${x1} ${y0 + r}`,
    `V${y1 - r}`,
    `A${r} ${r} 0 0 1 ${x1 - r} ${y1}`,
    `H${x0 + r}`,
    `A${r} ${r} 0 0 1 ${x0} ${y1 - r}`,
    `V${tailBottom}`,
    `L${x0 - TAIL_OUT} ${tipY}`,
    `L${x0} ${tailTop}`,
    `V${y0 + r}`,
    `A${r} ${r} 0 0 1 ${x0 + r} ${y0}`,
    "Z",
  ].join(" ");
}

function SpeechBubble({ bubble, side, cells, busy, onBuy, onTry, onCancel }: { bubble: Bubble; side: "left" | "right"; cells: number | null; busy: boolean; onBuy: () => void; onTry: () => void; onCancel: () => void }) {
  const short = bubble.buy && bubble.brush && cells !== null && cells < bubble.brush.price;
  // 대사마다 말풍선 크기가 다르므로, 글자가 놓인 칸의 크기를 재서 그 크기에 맞는 말풍선을 그린다
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const box = boxRef.current!;
    const measure = () => setSize((s) => (s && s.w === box.offsetWidth && s.h === box.offsetHeight ? s : { w: box.offsetWidth, h: box.offsetHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={boxRef} className="relative w-max max-w-[min(34rem,42vw)] px-7 py-5 text-[clamp(0.95rem,2.2vh,1.15rem)] font-extrabold leading-snug">
      {/* 바탕: 흰 몸통과 꼬리(캐릭터 쪽)를 한 줄의 테두리로 그려 꼬리 이음새가 어긋나지 않는다. 왼쪽에 설 때는 좌우를 뒤집는다 */}
      {size && (
        <svg
          width={size.w}
          height={size.h}
          className="absolute inset-0 overflow-visible"
          style={{ filter: "drop-shadow(0 10px 14px rgba(30, 130, 220, 0.14))" }}
          aria-hidden="true"
        >
          <path
            d={bubblePath(size.w, size.h)}
            transform={side === "left" ? `translate(${size.w} 0) scale(-1 1)` : undefined}
            fill="#FFFFFF"
            stroke={BUBBLE_INK}
            strokeWidth={BUBBLE_STROKE}
            strokeLinejoin="round"
          />
        </svg>
      )}
      <p className="relative" aria-live="polite">{bubble.text}</p>
      {bubble.brush && (
        <div className="relative mt-3 flex gap-2 whitespace-nowrap">
          {bubble.buy && (
            <button
              type="button"
              onClick={onBuy}
              disabled={busy || short}
              className="rounded-full bg-[#E23B3B] px-4 py-1.5 text-sm font-black text-white transition hover:bg-[#B8262B] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {short ? "셀이 부족해요" : busy ? "사는 중…" : `${bubble.brush.price}셀에 사기`}
            </button>
          )}
          <button type="button" onClick={onTry} className="rounded-full border-2 border-[#2B1A1A] bg-[#FFF6C2] px-4 py-1 text-sm font-black text-[#2B1A1A] transition hover:bg-[#FFE98A]">
            체험해보기
          </button>
          {bubble.buy && (
            <button type="button" onClick={onCancel} className="rounded-full px-3 py-1.5 text-sm font-bold text-ink-muted transition hover:bg-slate-100">
              그만두기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** 중앙선 아래 칸 하나의 틀 (어두운 바탕에 크림색 테두리) */
const panel = "rounded-2xl border-4 border-[#F3E2C4] bg-[#2A1C17]/75 text-[#FFF8EC] shadow-lg backdrop-blur-[1px]";

/** 오른쪽 메뉴 칸의 한 줄: 마우스를 올리면 앞에 하트가 나온다 */
function MenuItem({ label, sub, small, onClick }: { label: string; sub?: string; small?: boolean; onClick: () => void }) {
  // small: 종류 4개가 스크롤 없이 한 칸에 들어가게 줄 간격을 줄인다 (글자는 최대 24px, 창이 낮으면 작아진다)
  const text = small ? "text-[clamp(0.95rem,3.2vh,1.5rem)]" : "text-[clamp(1.05rem,3.2vh,1.5rem)]";
  return (
    <button type="button" onClick={onClick} className={`group flex w-full items-center gap-2 rounded-lg px-2 text-left transition hover:bg-white/10 ${small ? "py-[clamp(0rem,0.4vh,0.25rem)]" : "py-1.5"}`}>
      <span className={`${text} text-[#E8473F] opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100`} aria-hidden="true">♥</span>
      <span className={`${text} font-black leading-tight`}>{label}</span>
      {sub && <span className={`ml-auto font-bold text-[#F3E2C4]/70 ${small ? "text-[clamp(0.8rem,2.8vh,1.5rem)]" : "text-[clamp(0.7rem,1.6vh,0.95rem)]"}`}>{sub}</span>}
    </button>
  );
}

/** 첫 화면: 왼쪽 인사말, 오른쪽 메뉴. 특수 브러쉬를 누르면 오른쪽 메뉴가 브러쉬 종류 4개로 바뀐다 */
function MenuPanel({ cells, kinds, counts, onBrushes, onKind, onBack }: {
  cells: number | null;
  kinds: boolean;
  counts: Partial<Record<BrushCategory, number>>;
  onBrushes: () => void;
  onKind: (id: BrushCategory) => void;
  onBack: () => void;
}) {
  return (
    <div className="grid h-full grid-cols-[1.4fr_1fr] gap-4">
      <div className={`${panel} space-y-3 p-[clamp(1rem,3vh,2rem)] text-[clamp(1rem,2.6vh,1.4rem)] font-bold leading-relaxed`}>
        {kinds ? (
          <>
            <p>* 특수 브러쉬는 네 가지 종류가 있어요.</p>
            <p>* 종류를 고르면 붓 상자를 꺼내 줄게요.</p>
          </>
        ) : (
          <>
            <p>* 어서 오세요! 도로 기프트샵이에요.</p>
            <p>* 그림을 더 반짝이게 해 줄 물건을 팔고 있어요.</p>
          </>
        )}
      </div>
      <div className={`${panel} flex min-h-0 flex-col p-[clamp(0.75rem,2.4vh,1.75rem)]`}>
        {kinds ? (
          BRUSH_CATEGORIES.map((c, i) => (
            <MenuItem key={c.id} small label={`${i + 1}. ${c.label}`} sub={counts[c.id] !== undefined ? `${counts[c.id]}개` : undefined} onClick={() => onKind(c.id)} />
          ))
        ) : (
          <MenuItem label="1. 특수 브러쉬" onClick={onBrushes} />
        )}
        {/* 맨 아래 줄: (종류 목록일 때) 처음으로 버튼과 보유 셀을 한 줄에 둔다 */}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          {kinds ? (
            <button type="button" onClick={onBack} className="rounded-full px-2 py-0.5 text-[clamp(0.75rem,1.8vh,0.9rem)] font-bold text-[#F3E2C4] transition hover:bg-white/10">
              ← 처음으로
            </button>
          ) : (
            <span />
          )}
          <p className="text-[clamp(0.85rem,2.1vh,1.15rem)] font-black text-[#FFD23F]">보유 셀 {cells === null ? "…" : cells.toLocaleString()}</p>
        </div>
      </div>
    </div>
  );
}

export default function ShopPage() {
  const { cells, brushes, error, buy } = useSpecialBrushes(true);
  // 그리기 화면의 특수 브러쉬에서 왔으면(#/shop?from=<그리던 화면>&brush=<붓>) 브러쉬 상자부터 보여 주고, 나갈 때 그 화면으로 돌아간다
  const [from] = useState(() => {
    const path = queryParam("from");
    return isAppPath(path) ? path : null;
  });
  const [wanted] = useState(() => queryParam("brush"));
  const [view, setView] = useState<"menu" | "brushes">(from ? "brushes" : "menu");
  // 첫 화면 오른쪽 메뉴가 브러쉬 종류 목록인지
  const [kinds, setKinds] = useState(false);
  // 상자에 꺼내 놓은 종류와 몇 번째 상자(10개씩)인지
  const [category, setCategory] = useState<BrushCategory>("pattern");
  const [page, setPage] = useState(0);
  // 마지막으로 넘긴 쪽 (1: 다음, -1: 이전). 붓이 들어오고 나가는 방향을 정한다
  const [turnDir, setTurnDir] = useState<1 | -1>(1);
  const [bubble, setBubble] = useState<Bubble>({ text: from ? "마음에 드는 브러쉬를 골라 보세요!" : GREETING });
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 이젤에 올라간 붓과 이젤이 들어와 있는지. tryCount 는 체험할 때마다 캔버스를 새로 만들기 위한 key
  const [easelBrush, setEaselBrush] = useState<SpecialBrush | null>(null);
  const [trying, setTrying] = useState(false);
  // 체험을 끝내고 돌아가는 중인지: 오른쪽 말풍선을 이젤이 다 나간 뒤에 띄우려고 쓴다
  const [returning, setReturning] = useState(false);
  const [tryCount, setTryCount] = useState(0);

  /** 나가기: 그리기 화면에서 왔으면 그 화면으로 돌아가 그리던 그림을 바로 이어 그린다 (resume=1, lib/drawingDraft.ts) */
  const leave = () => {
    if (!from) return navigate("/");
    const [path, query = ""] = from.split("?");
    const params = new URLSearchParams(query);
    params.set("resume", "1");
    // 고른 붓을 가지고 있으면(방금 샀으면) 그리기 화면에서 바로 그 붓을 쥔다
    const owned = brushes?.find((b) => b.slug === selected && b.owned);
    if (owned) params.set("brush", owned.slug);
    else params.delete("brush");
    navigate(`${path}?${params}`);
  };

  const openBrushes = () => {
    setKinds(true);
    setBubble({ text: PICK_KIND });
  };
  const openKind = (id: BrushCategory) => {
    setCategory(id);
    setPage(0);
    setSelected(null);
    setView("brushes");
    setBubble({ text: `${categoryLabel(id)} 브러쉬예요. 마음에 드는 붓을 골라 보세요!` });
  };
  const counts: Partial<Record<BrushCategory, number>> = {};
  for (const b of brushes ?? []) counts[b.category] = (counts[b.category] ?? 0) + 1;
  const inKind = brushes?.filter((b) => b.category === category) ?? [];
  const pages = Math.max(1, Math.ceil(inKind.length / PER_BOX));
  const boxBrushes = inKind.slice(page * PER_BOX, page * PER_BOX + PER_BOX);
  /** 이젤을 오른쪽 화면 밖 대기 자리로 돌려보낸다 */
  const closeEasel = () => {
    if (trying) setReturning(true);
    setTrying(false);
  };
  const startTry = () => {
    const b = bubble.brush;
    if (!b) return;
    setEaselBrush(b);
    setTryCount((n) => n + 1);
    setBubble({ text: "마음껏 그려보세요!" });
    // 이젤 틀은 늘 오른쪽 화면 밖에 대기하고 있어서, 자리만 바꾸면 미끄러져 들어온다
    setTrying(true);
  };
  const stopTry = () => {
    closeEasel();
    if (easelBrush) setBubble(brushBubble(brushes?.find((b) => b.slug === easelBrush.slug) ?? easelBrush));
  };

  /** 다른 상자로 넘긴다 (같은 종류의 이전·다음 붓 10개) */
  const turnPage = (to: number) => {
    closeEasel();
    setSelected(null);
    setTurnDir(to > page ? 1 : -1);
    setPage(to);
    setBubble({ text: `${categoryLabel(category)} 브러쉬 ${to + 1}번째 상자예요.` });
  };
  /** 브러쉬 상자에서 종류 고르기로 돌아간다 */
  const backToMenu = () => {
    closeEasel();
    setView("menu");
    setKinds(true);
    setSelected(null);
    setBubble({ text: PICK_KIND });
  };
  /** 종류 목록에서 첫 메뉴로 */
  const backToTop = () => {
    setKinds(false);
    setBubble({ text: GREETING });
  };
  const pick = (b: SpecialBrush) => {
    closeEasel();
    setSelected(b.slug);
    setBubble(brushBubble(b));
  };
  // 그리기 화면에서 안 산 붓을 눌러 왔으면, 목록을 불러온 뒤 그 붓을 골라 가격을 보여 준다 (한 번만)
  const pickedWanted = useRef(false);
  useEffect(() => {
    if (pickedWanted.current || !wanted || !brushes) return;
    pickedWanted.current = true;
    const b = brushes.find((x) => x.slug === wanted);
    if (b) {
      // 그 붓이 든 종류와 상자를 꺼낸다
      const index = brushes.filter((x) => x.category === b.category).findIndex((x) => x.slug === b.slug);
      setCategory(b.category);
      setPage(Math.floor(index / PER_BOX));
      setSelected(b.slug);
      setBubble(brushBubble(b));
    }
  }, [wanted, brushes]);

  const purchase = () => {
    const b = bubble.brush;
    if (!b) return;
    setBusy(true);
    buy(b.slug)
      .then(
        () => setBubble({ text: `고마워요! 이제 ${b.name} 브러쉬를 쓸 수 있어요.`, brush: { ...b, owned: true } }),
        (err: Error) => setBubble({ text: err.message, brush: b, buy: true }),
      )
      .finally(() => setBusy(false));
  };

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-[#2A1C17] text-ink">
      {/* 중앙선 위: 매대 배경, 점원, 말풍선 */}
      <section className="relative h-1/2 shrink-0 overflow-hidden bg-[#3A1F12]">
        <ShopWall className="absolute inset-0 h-full w-full" />
        {/* 화면 폭 전체에 걸친 줄이라 빈 곳은 클릭을 막지 않게 하고, 버튼과 셀 표시만 마우스를 받는다 */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between px-5 py-4 *:pointer-events-auto sm:px-8">
          <button type="button" onClick={leave} className="rounded-full border border-white/80 bg-white/85 px-4 py-2 text-sm font-bold text-[#7A3E1F] shadow-sm transition hover:bg-white">
            {from ? "← 그리기로 돌아가기" : "← 메인으로"}
          </button>
          <span className="rounded-full border-2 border-[#F2A91D] bg-[#FFF6C2] px-4 py-1.5 text-sm font-black text-[#7A4A00] shadow-sm">
            보유 셀 {cells === null ? "…" : cells.toLocaleString()}
          </span>
        </div>
        {/* 이젤 캔버스: 말풍선 자리, 카운터 뒤에 선다. 다리 윗부분만 카운터 너머로 보이도록 내려 둔다 */}
        <div
          inert={!trying}
          className={`absolute bottom-[-22%] left-[calc(50%+min(22vh,16rem))] z-20 h-[125%] transition-transform duration-700 ease-in-out ${trying ? "translate-x-0" : "translate-x-[100vw]"}`}
        >
          {easelBrush && <EaselCanvas key={tryCount} slug={easelBrush.slug} name={easelBrush.name} onBack={stopTry} className="h-full" />}
        </div>
        {/* 몸만 오려 낸 그림이라 아래쪽이 중앙선에 딱 붙는다. 카운터 뒤로 살짝 들어가도록 6px 내려 둔다 (넘친 부분은 이 칸이 잘라 낸다) */}
        <img src="/assets/shop/clerk.png" alt="기프트샵 점원" className="absolute -bottom-[6px] left-1/2 h-[84%] w-auto -translate-x-1/2 object-contain drop-shadow-xl" />
        {/* 말풍선: 평소에는 캐릭터 오른쪽, 체험하는 동안에는 캐릭터 왼쪽.
            옆으로 미끄러지지 않고, 자리가 바뀌면 key 로 새로 만들어 원래 자리에서 사라졌다가 새 자리에 톡 나타난다 */}
        <div
          key={trying ? "left" : "right"}
          className={`bubble-pop absolute bottom-[42%] left-1/2 z-10 ${trying ? "-translate-x-[calc(100%+min(22vh,16rem)+3rem)]" : "translate-x-[min(22vh,16rem)]"}`}
          // 왼쪽으로 갈 때는 잠깐 뒤에, 오른쪽으로 돌아올 때는 이젤이 나가기 시작하고 0.15초 뒤 나타난다
          style={{ animationDelay: trying ? "0.2s" : returning ? "0.15s" : "0s" }}
        >
          <SpeechBubble bubble={bubble} side={trying ? "left" : "right"} cells={cells} busy={busy} onBuy={purchase} onTry={startTry} onCancel={() => setBubble({ text: "천천히 둘러보세요!" })} />
        </div>
      </section>

      {/* 중앙선 */}
      <div className="h-2 shrink-0 bg-[#F3E2C4]" aria-hidden="true" />

      {/* 중앙선 아래: 첫 화면 칸과 브러쉬 상자가 옆으로 나란히 있고, 고른 쪽으로 밀어 보여 준다 */}
      <section aria-label="상품" className="relative min-h-0 flex-1 overflow-hidden">
        <CounterBackdrop className="absolute inset-0 h-full w-full" />
        <div className={`relative flex h-full w-[200%] transition-transform duration-500 ease-out ${view === "brushes" ? "-translate-x-1/2" : "translate-x-0"}`}>
          <div className="h-full w-1/2 p-[clamp(0.75rem,3vh,2rem)]" inert={view !== "menu"}>
            <div className="mx-auto h-full max-w-6xl">
              <MenuPanel cells={cells} kinds={kinds} counts={counts} onBrushes={openBrushes} onKind={openKind} onBack={backToTop} />
            </div>
          </div>
          {/* 상자는 칸 맨 위(카운터 윗모서리)에서 조금만 내려 두고, 그 아래 남는 자리 가운데에 종류·상자 순서 표시를 둔다 */}
          <div className="relative flex h-full w-1/2 flex-col items-center px-[clamp(0.5rem,2vh,1.5rem)] pb-[clamp(0.5rem,2vh,1.5rem)] pt-[clamp(0.5rem,2.5vh,1.5rem)]" inert={view !== "brushes"}>
            <button type="button" onClick={backToMenu} className="absolute left-5 top-3 z-10 rounded-full border-2 border-[#F3E2C4] bg-[#2A1C17]/85 px-4 py-1.5 text-sm font-bold text-[#FFF8EC] transition hover:bg-[#2A1C17] sm:left-8">
              ← 종류 고르기
            </button>
            {error ? (
              <p className="m-auto font-bold text-red-300">{error}</p>
            ) : brushes ? (
              <>
                <BrushBox
                  // 종류가 바뀌면 상자를 새로 꺼내고, 같은 종류 안에서 넘길 때는 붓 줄만 밀려가며 바뀐다
                  key={category}
                  turnKey={String(page)}
                  dir={turnDir}
                  brushes={boxBrushes}
                  slots={PER_BOX}
                  selected={selected}
                  onPick={pick}
                  prev={page > 0 ? { label: `${categoryLabel(category)} 이전 브러쉬 보기`, onClick: () => turnPage(page - 1) } : undefined}
                  next={page < pages - 1 ? { label: `${categoryLabel(category)} 다음 브러쉬 보기`, onClick: () => turnPage(page + 1) } : undefined}
                  // 높이는 너비에 맞춰 정해지고, 칸이 낮으면 아래 순서 표시 자리만 남기고 줄어든다
                  className="min-h-0 w-full max-w-6xl shrink"
                />
              </>
            ) : (
              <p className="m-auto font-bold text-[#FFF8EC]">브러쉬를 꺼내는 중…</p>
            )}
            {/* 지금 보는 종류와 몇 번째 상자인지: 상자와 칸 아래쪽 사이 가운데에 크게 */}
            <div className="flex w-full shrink-0 grow items-center justify-center pt-[clamp(0.25rem,1vh,0.75rem)]">
              <div className="flex items-center gap-3 rounded-full border-[3px] border-[#F3E2C4] bg-[#2A1C17]/90 px-6 py-1.5 text-[clamp(1.05rem,2.8vh,1.5rem)] font-black text-[#FFF8EC] shadow-lg">
                {categoryLabel(category)}
                {pages > 1 && (
                  <span className="tabular-nums text-[#FFD23F]">
                    {page + 1} / {pages}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
