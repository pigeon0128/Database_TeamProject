// 그림을 그리는 캔버스 컴포넌트 (스토리 장면, 캐릭터 그리기 공용).
// - 밑그림 이미지를 아래에 깔고, 그 위 투명 캔버스에 사용자의 획을 그린다.
// - 획은 점 배열(Stroke)로 저장해 두고, 되돌리기 등으로 목록이 바뀌면 처음부터 다시 그린다.
// - 손떨림 보정, 시작·끝 흐리기(Fade), 확대/이동(마우스 휠로 확대, 오른쪽 버튼 드래그로 이동, 터치는 두 손가락), 이미지 내보내기를 담당한다.
// - 색칠(regions 가 있는 밑그림): 밑그림과 펜 선 사이의 색칠 층에 색·무늬를 칠한다. 붓을 댄 구역 안에만 칠해진다 (lib/drawing/paint.ts).
//   색칠 층 위에 밑그림의 선만 다시 덮어서 칠해도 따라 그릴 흰 선이 보인다. 채점은 펜 선 캔버스만 읽으므로 색칠은 점수에 영향이 없다.
//   층 순서: 밑그림 → 색칠 → 밑그림 선 → 펜 선
// - 지우개는 펜 선은 구역과 상관없이 지우고, 색은 칠하기처럼 처음 댄 구역 안에서만 지운다.
// - 채우기(paintBrush.fill): 누른 자리의 구역 전체를 한 번에 칠한다. 스포이드(picking): 누른 자리에 칠해진 색을 onPick 으로 알려 준다.
import { forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CanvasControlsSlot } from "./drawing/canvasSlots";
import { useBrushTextures } from "../lib/drawing/brushPatterns";
import { applyClipped, drawMarks, eraseMarks, makeCanvas, regionOf, renderPaint } from "../lib/drawing/paint";
import type { Region, Regions } from "../lib/drawing/regions";
import { applyStyle, drawDot, drawSegment, drawStroke } from "../lib/drawing/penStroke";
import { taper, visibleActions, visibleStrokes, type DrawAction, type PaintStroke, type Point, type Stroke } from "../lib/drawing/strokes";

/** 색칠 브러쉬 (null 이면 펜) */
export type PaintBrush = Pick<PaintStroke, "pattern" | "color" | "size" | "fill">;

export type TracingCanvasHandle = {
  /** 흰 배경 위에 사용자가 그린 선만 합쳐서 PNG data URL로 반환 */
  exportImage: (withGuide: boolean) => string | null;
  /** 사용자가 칠한 색과 그린 선만, 투명 배경 PNG data URL (리더보드·마이룸에 올리는 완성 그림. 밑그림은 넣지 않는다) */
  exportDrawing: () => string | null;
  /** 칠할 수 있는 곳(흰 선이 아닌 모든 구역) 중 색을 칠한 비율 (0~100). 색칠할 수 없는 화면이면 null */
  fillPercent: () => number | null;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
};

type Props = {
  /** 준비 중이면 null */
  guideSrc: string | null;
  width: number;
  height: number;
  guideOpacity: number;
  showGuide: boolean;
  color: string;
  size: number;
  erase: boolean;
  /** 손떨림 보정 세기 (0~1) */
  smoothing: number;
  /** 시작·끝 흐리기 길이(캔버스 픽셀) */
  fade: number;
  actions: DrawAction[];
  /** 펜 획이나 색칠 획을 다 그었을 때 */
  onStrokeEnd: (stroke: Stroke | PaintStroke) => void;
  /** 색칠할 구역 (밑그림을 나눈 것). 없으면 색칠하지 않는다 (캐릭터 그리기) */
  regions?: Regions | null;
  /** 고른 색칠 브러쉬. null 이면 펜으로 그린다 (지우개일 때는 무시) */
  paintBrush?: PaintBrush | null;
  /** 스포이드: true 면 그리지 않고, 누른 자리의 색을 onPick 으로 알려 준다 */
  picking?: boolean;
  onPick?: (color: string) => void;
  /** true 면 눌러도 아무것도 하지 않는다 (특수 브러쉬를 아직 고르지 않았을 때) */
  idle?: boolean;
  /** 획을 긋기 시작할 때 (타이머용) */
  onStrokeStart?: () => void;
  /** 획 목록이 바뀌어 다시 그린 뒤 호출 (획을 다 그었을 때, 되돌리기·지우기 등) (채점용) */
  onChange?: (canvas: HTMLCanvasElement) => void;
  /** 그리는 중에 펜이 움직여 캔버스에 그린 뒤 호출. stroke 는 아직 목록에 들어가지 않은, 그리는 중인 획 (실시간 채점용) */
  onDrawing?: (canvas: HTMLCanvasElement, stroke: Stroke) => void;
};

// 채점할 때 픽셀을 자주 읽으므로 willReadFrequently로 연다.
const getCtx = (canvas: HTMLCanvasElement) => canvas.getContext("2d", { willReadFrequently: true })!;

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const ZOOM_STEP = 1.25;
/** 색칠 비율을 셀 때 칠한 것으로 보는 최소 알파값 (따라 그리기 채점 traceScore.ts 와 같다) */
const PAINT_ALPHA_MIN = 40;

type View = { z: number; tx: number; ty: number };
type Mode = "none" | "draw" | "paint" | "pan" | "pinch" | "blocked";

/** 그리는 중인 색칠 획(또는 지우개가 색을 지우는 자국): 붓 자국(marks)과 구역으로 자른 결과(clip) 캔버스, 이미 그린 점 수 */
type LivePaint = { stroke: PaintStroke; region: Region; marks: HTMLCanvasElement; clip: HTMLCanvasElement; drawn: number; erase: boolean };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const TracingCanvas = forwardRef<TracingCanvasHandle, Props>(function TracingCanvas(
  { guideSrc, width, height, guideOpacity, showGuide, color, size, erase, smoothing, fade, actions, onStrokeEnd, onStrokeStart, onChange, onDrawing, regions, paintBrush, picking, onPick, idle },
  ref,
) {
  const viewportRef = useRef<HTMLDivElement>(null);
  /** 확대·축소 버튼을 놓을 자리 (DrawingShell 이 그림판 오른쪽 위 바깥에 만든다) */
  const controls = useContext(CanvasControlsSlot);
  const controlsSlot = controls?.slot ?? null;
  /** 빈자리가 좁으면 세로로 좁게 ("+ / 100% / −") */
  const vertical = !!controlsSlot && controls?.layout !== "wide";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const guideRef = useRef<HTMLImageElement>(null);
  /** 색칠 층 (보이는 캔버스)과 밑그림 선 층 */
  const paintRef = useRef<HTMLCanvasElement>(null);
  const linesRef = useRef<HTMLCanvasElement>(null);
  /** 다 그은 색칠 획만 모은 캔버스 (그리는 중에는 여기에 이번 획을 겹쳐 보여 준다) */
  const paintDone = useRef<HTMLCanvasElement | null>(null);
  const livePaint = useRef<LivePaint | null>(null);
  const paintFrame = useRef(0);
  const current = useRef<Stroke | null>(null);
  /** 그리는 중인 획의 누적 길이 */
  const dists = useRef<number[]>([0]);
  /** 손떨림 보정이 적용된 펜 위치와 실제 마지막 입력 위치 */
  const smoothed = useRef<Point>([0, 0]);
  const rawLast = useRef<Point>([0, 0]);

  // 확대/이동 상태: 캔버스를 z배로 키우고 (tx, ty)만큼 옮겨서 보여 준다. 페이지 레이아웃은 그대로다.
  const [view, setView] = useState<View>({ z: 1, tx: 0, ty: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [panning, setPanning] = useState(false);

  const mode = useRef<Mode>("none");
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ view, x: 0, y: 0, dist: 1 });

  const clampView = useCallback((v: View): View => {
    const el = viewportRef.current;
    const vw = el?.clientWidth ?? 0;
    const vh = el?.clientHeight ?? 0;
    const z = clamp(v.z, MIN_ZOOM, MAX_ZOOM);
    return { z, tx: clamp(v.tx, vw - vw * z, 0), ty: clamp(v.ty, vh - vh * z, 0) };
  }, []);

  /** 뷰포트 안의 점 (px, py)를 기준으로 확대/축소. 점을 생략하면 가운데 기준 */
  const zoomAt = useCallback(
    (factor: number, px?: number, py?: number) => {
      const el = viewportRef.current;
      if (!el) return;
      const x = px ?? el.clientWidth / 2;
      const y = py ?? el.clientHeight / 2;
      setView((v) => {
        const z = clamp(v.z * factor, MIN_ZOOM, MAX_ZOOM);
        const k = z / v.z;
        return clampView({ z, tx: x - (x - v.tx) * k, ty: y - (y - v.ty) * k });
      });
    },
    [clampView],
  );

  const resetZoom = useCallback(() => setView({ z: 1, tx: 0, ty: 0 }), []);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = getCtx(canvas);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, width, height);
    for (const s of visibleStrokes(actions)) drawStroke(ctx, s);
    onChange?.(canvas);
  }, [actions, width, height, onChange]);

  useEffect(redraw, [redraw]);

  /** 보이는 색칠 층. 지우개가 남긴 지우기 모드(destination-out)를 되돌려 놓고 준다 */
  const paintDisplay = () => {
    const ctx = paintRef.current!.getContext("2d")!;
    ctx.globalCompositeOperation = "source-over";
    return ctx;
  };

  // 밑그림 선 층은 구역을 나눌 때 한 번 그린다. 밑그림이 바뀌면 (AI 밑그림 새로 만들기) 앞 선을 지우고 그린다
  useEffect(() => {
    const canvas = linesRef.current;
    if (!regions || !canvas) return;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(regions.lines, 0, 0);
  }, [regions]);

  // 그림 브러쉬(디자인 시안) 그림을 다 불러오면 평균색으로 칠해 둔 자리를 그림으로 다시 그린다
  const texturesLoaded = useBrushTextures();

  // 색칠 층: 획 목록이 바뀌면 처음부터 다시 그린다 (되돌리기·지우기·이어 그리기 불러오기 포함)
  useEffect(() => {
    if (!regions || !paintRef.current) return;
    paintDone.current ??= makeCanvas(width, height);
    renderPaint(paintDone.current.getContext("2d")!, visibleActions(actions), regions);
    const ctx = paintDisplay();
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(paintDone.current, 0, 0);
  }, [actions, regions, width, height, texturesLoaded]);

  useEffect(() => () => cancelAnimationFrame(paintFrame.current), []);

  /** 그리는 중인 색칠 획: 그 구역 사각형만 (다 그은 색 + 이번 획)으로 다시 그린다 */
  const paintLive = () => {
    paintFrame.current = 0;
    const live = livePaint.current;
    if (!live || !paintRef.current || !paintDone.current) return;
    const { stroke, region: r, marks, clip } = live;
    drawMarks(marks, stroke, r, live.drawn);
    live.drawn = stroke.points.length;
    const ctx = paintDisplay();
    ctx.clearRect(r.x, r.y, r.w, r.h);
    ctx.drawImage(paintDone.current, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    applyClipped(ctx, marks, clip, r, live.erase);
  };
  const schedulePaint = () => {
    if (!paintFrame.current) paintFrame.current = requestAnimationFrame(paintLive);
  };
  /** 그리던 색칠 획을 버린다 (두 손가락 확대가 시작될 때) */
  const cancelPaint = () => {
    const live = livePaint.current;
    if (!live) return;
    livePaint.current = null;
    cancelAnimationFrame(paintFrame.current);
    paintFrame.current = 0;
    const { x, y, w, h } = live.region;
    const ctx = paintDisplay();
    ctx.clearRect(x, y, w, h);
    ctx.drawImage(paintDone.current!, x, y, w, h, x, y, w, h);
  };
  /** 그리던 색칠 획이나 지우개 자국을 마저 그리고 끝낸다 */
  const finishPaint = () => {
    const live = livePaint.current;
    if (!live) return null;
    cancelAnimationFrame(paintFrame.current);
    paintLive();
    livePaint.current = null;
    return live;
  };
  const startLive = (stroke: PaintStroke, region: Region, erase: boolean) => {
    livePaint.current = { stroke, region, marks: makeCanvas(region.w, region.h), clip: makeCanvas(region.w, region.h), drawn: 0, erase };
    schedulePaint();
  };

  useImperativeHandle(ref, () => ({
    exportImage(withGuide) {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const out = document.createElement("canvas");
      out.width = width;
      out.height = height;
      const ctx = out.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      if (withGuide && guideRef.current) {
        ctx.globalAlpha = guideOpacity;
        ctx.drawImage(guideRef.current, 0, 0, width, height);
        ctx.globalAlpha = 1;
      }
      if (regions && paintDone.current) {
        ctx.drawImage(paintDone.current, 0, 0);
        if (withGuide) ctx.drawImage(regions.lines, 0, 0);
      }
      ctx.drawImage(canvas, 0, 0);
      return out.toDataURL("image/png");
    },
    exportDrawing() {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      if (!regions || !paintDone.current) return canvas.toDataURL("image/png");
      // 색칠 층 위에 펜 선을 겹친다. 밑그림 선은 리더보드가 밑에 깔아 보여 주므로 넣지 않는다 (겹쳐 두 번 보이지 않게)
      const out = makeCanvas(width, height);
      const ctx = out.getContext("2d")!;
      ctx.drawImage(paintDone.current, 0, 0);
      ctx.drawImage(canvas, 0, 0);
      return out.toDataURL("image/png");
    },
    fillPercent() {
      if (!regions || !paintDone.current || regions.paintable === 0) return null;
      // 색은 구역 마스크로 잘라서 칠하므로 흰 선 위에는 칠해지지 않는다. 칠한 픽셀을 모두 세면 구역 안을 칠한 픽셀 수다
      const data = paintDone.current.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, width, height).data;
      let painted = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] >= PAINT_ALPHA_MIN) painted++;
      return Math.min(100, (painted / regions.paintable) * 100);
    },
    zoomIn: () => zoomAt(ZOOM_STEP),
    zoomOut: () => zoomAt(1 / ZOOM_STEP),
    resetZoom,
  }));

  // 휠: 캔버스 위에서는 페이지를 스크롤하지 않고 커서 위치 기준으로 확대/축소 (트랙패드 핀치도 같다).
  // 캔버스 밖의 Ctrl+휠은 브라우저 확대만 막는다.
  useEffect(() => {
    const el = viewportRef.current!;
    const onViewportWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      // 마우스 휠은 한 칸이 deltaY 100 안팎, 트랙패드는 작은 값이 여러 번 온다
      const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomAt(Math.exp(-delta * 0.0025), e.clientX - rect.left, e.clientY - rect.top);
    };
    const onWindowWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && !el.contains(e.target as Node)) e.preventDefault();
    };
    el.addEventListener("wheel", onViewportWheel, { passive: false });
    window.addEventListener("wheel", onWindowWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onViewportWheel);
      window.removeEventListener("wheel", onWindowWheel);
    };
  }, [zoomAt]);

  // 창 크기가 바뀌면 이동 범위를 다시 맞춘다.
  useEffect(() => {
    const ro = new ResizeObserver(() => setView((v) => clampView(v)));
    ro.observe(viewportRef.current!);
    return () => ro.disconnect();
  }, [clampView]);

  const toCanvasPoint = (e: PointerEvent | React.PointerEvent): Point => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return [((e.clientX - rect.left) * width) / rect.width, ((e.clientY - rect.top) * height) / rect.height];
  };

  /** 스포이드: (x, y)에 보이는 색. 펜 선이 위에 있으면 펜 색, 아니면 칠한 색. 아무것도 안 칠한 곳이면 null */
  const colorAt = ([x, y]: Point) => {
    const px = Math.floor(x);
    const py = Math.floor(y);
    if (px < 0 || py < 0 || px >= width || py >= height) return null;
    for (const c of [canvasRef.current, paintDone.current]) {
      if (!c) continue;
      const d = getCtx(c).getImageData(px, py, 1, 1).data;
      if (d[3] > 40) return `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    }
    return null;
  };

  const pinchInfo = () => {
    const [a, b] = [...pointers.current.values()];
    const rect = viewportRef.current!.getBoundingClientRect();
    return { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 이미 끝난 포인터면 캡처 없이 진행
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 두 손가락: 그리던 선은 취소하고 확대/이동
    if (pointers.current.size === 2) {
      if (current.current) {
        current.current = null;
        redraw();
      }
      // 색칠 획이나 지우개가 색칠 층에 낸 자국도 되돌린다
      cancelPaint();
      mode.current = "pinch";
      gesture.current = { view: viewRef.current, ...pinchInfo() };
      return;
    }
    if (pointers.current.size > 2 || mode.current !== "none") return;

    // 오른쪽 버튼으로 끌면 화면 이동 (오른쪽 버튼 메뉴는 아래 onContextMenu 에서 막는다)
    if (e.button === 2) {
      e.preventDefault();
      mode.current = "pan";
      setPanning(true);
      gesture.current = { view: viewRef.current, x: e.clientX, y: e.clientY, dist: 1 };
      return;
    }
    if (e.button !== 0) return;

    const start = toCanvasPoint(e);
    if (idle) return;
    // 스포이드: 그 자리의 색을 고른다. 손을 뗄 때까지 다른 동작은 하지 않는다
    if (picking) {
      const picked = colorAt(start);
      if (picked) onPick?.(picked);
      mode.current = "blocked";
      return;
    }
    // 채우기: 누른 자리의 구역 전체를 한 번에 칠한다
    if (regions && paintBrush?.fill && !erase) {
      const stroke: PaintStroke = { type: "paint", ...paintBrush, points: [start] };
      if (!regionOf(regions, stroke.points)) return;
      onStrokeStart?.();
      onStrokeEnd(stroke);
      mode.current = "blocked";
      return;
    }
    // 색칠: 붓을 댄 자리의 구역을 정하고, 붓을 뗄 때까지 그 구역 안에만 칠한다. 선 위에서 멀리 떨어진 곳이면 칠하지 않는다.
    if (regions && paintBrush && !erase) {
      const stroke: PaintStroke = { type: "paint", ...paintBrush, points: [start] };
      const region = regionOf(regions, stroke.points);
      if (!region) return;
      mode.current = "paint";
      onStrokeStart?.();
      startLive(stroke, region, false);
      return;
    }

    mode.current = "draw";
    onStrokeStart?.();
    const ctx = getCtx(e.currentTarget);
    const stroke: Stroke = { type: "stroke", color, size, erase, fade, points: [start] };
    current.current = stroke;
    dists.current = [0];
    smoothed.current = start;
    rawLast.current = start;
    applyStyle(ctx, stroke);
    drawDot(ctx, start, size * taper(0, Infinity, fade));
    // 지우개: 색은 처음 댄 구역 안에서만 지운다 (선 위에서 멀리 떨어진 곳에서 시작하면 펜 선만 지운다)
    const region = erase && regions && paintRef.current && paintDone.current ? regionOf(regions, stroke.points) : null;
    if (region) startLive(eraseMarks(stroke), region, true);
  };

  /** 보정된 점 p를 획에 붙이고 그 구간을 바로 그린다. 너무 가까운 점은 건너뛴다. */
  const addPoint = (ctx: CanvasRenderingContext2D, stroke: Stroke, p: Point) => {
    smoothed.current = p;
    const pts = stroke.points;
    const last = pts[pts.length - 1];
    const step = Math.hypot(p[0] - last[0], p[1] - last[1]);
    if (step < 0.5) return;
    pts.push(p);
    dists.current.push(dists.current[dists.current.length - 1] + step);
    const i = pts.length - 1;
    const w = stroke.size * taper(dists.current[i - 1], Infinity, stroke.fade);
    drawSegment(ctx, pts, i, w);
    if (livePaint.current?.erase) schedulePaint();
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (mode.current === "pinch" && pointers.current.size === 2) {
      const g = gesture.current;
      const now = pinchInfo();
      const z = clamp((g.view.z * now.dist) / g.dist, MIN_ZOOM, MAX_ZOOM);
      // 처음 두 손가락 사이에 있던 그림 위치가 지금 두 손가락 사이에 오도록
      const cx = (g.x - g.view.tx) / g.view.z;
      const cy = (g.y - g.view.ty) / g.view.z;
      setView(clampView({ z, tx: now.x - cx * z, ty: now.y - cy * z }));
      return;
    }
    if (mode.current === "pan") {
      const g = gesture.current;
      setView(clampView({ ...g.view, tx: g.view.tx + e.clientX - g.x, ty: g.view.ty + e.clientY - g.y }));
      return;
    }

    const live = livePaint.current;
    if (mode.current === "paint" && live) {
      // 색칠은 손떨림 보정 없이 그대로 따라간다 (구역 안에서 칠하는 것이라 흔들려도 괜찮다)
      const pts = live.stroke.points;
      const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const ev of events.length ? events : [e.nativeEvent]) {
        const p = toCanvasPoint(ev);
        const last = pts[pts.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 1) pts.push(p);
      }
      schedulePaint();
      return;
    }

    const stroke = current.current;
    if (mode.current !== "draw" || !stroke) return;
    const ctx = getCtx(e.currentTarget);
    applyStyle(ctx, stroke);
    // 손떨림 보정: 펜이 실제 커서를 천천히 따라오게 해서(지수 이동 평균) 흔들림을 걸러낸다.
    const follow = 1 - smoothing * 0.9;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const raw = toCanvasPoint(ev);
      rawLast.current = raw;
      const s = smoothed.current;
      addPoint(ctx, stroke, [s[0] + (raw[0] - s[0]) * follow, s[1] + (raw[1] - s[1]) * follow]);
    }
    onDrawing?.(e.currentTarget, stroke);
  };

  const handleUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    if (mode.current === "paint") {
      const live = finishPaint();
      // 목록에 넣으면 색칠 층을 다시 그리는 효과가 다 그은 색에 이 획을 더한다
      if (live) onStrokeEnd(live.stroke);
    }
    const stroke = current.current;
    if (mode.current === "draw" && stroke) {
      current.current = null;
      // 보정 때문에 뒤처진 펜을 손을 뗀 위치까지 마저 끌어온다.
      const ctx = getCtx(e.currentTarget);
      const raw = rawLast.current;
      for (let n = 0; n < 30; n++) {
        const s = smoothed.current;
        if (Math.hypot(raw[0] - s[0], raw[1] - s[1]) < 1) break;
        addPoint(ctx, stroke, [s[0] + (raw[0] - s[0]) * 0.5, s[1] + (raw[1] - s[1]) * 0.5]);
      }
      finishPaint();
      // 끝부분 페이드까지 반영된 모양은 onStrokeEnd → 다시 그리기에서 그려진다.
      onStrokeEnd(stroke);
    }
    if (mode.current === "pan") setPanning(false);
    // 핀치 후 손가락 하나가 남아 있으면, 모두 뗄 때까지 그리지 않는다.
    mode.current = pointers.current.size ? "blocked" : "none";
  };

  const zoomButton = "flex h-8 w-8 items-center justify-center rounded-full text-lg font-black text-ink hover:bg-sky-haze disabled:opacity-30";
  // 확대·축소 버튼: 그리기 화면 틀이 만든 자리(그림판 오른쪽 위 바깥)가 있으면 거기에, 없으면 그림판 안 오른쪽 아래에
  const zoomControls = (
    <div className={`flex items-center gap-0.5 whitespace-nowrap rounded-full bg-white/90 p-1 shadow-card backdrop-blur ${vertical ? "flex-col-reverse" : ""} ${controlsSlot ? "" : "absolute bottom-3 right-3"}`}>
      <button type="button" title="축소 (Ctrl -)" aria-label="축소" onClick={() => zoomAt(1 / ZOOM_STEP)} disabled={view.z <= MIN_ZOOM} className={zoomButton}>
        −
      </button>
      <button type="button" title="원래 크기 (Ctrl 0)" onClick={resetZoom} className={`rounded-full py-1 font-black tabular-nums text-ink hover:bg-sky-haze ${vertical ? "w-8 text-[10px]" : "min-w-14 px-2 text-xs"}`}>
        {Math.round(view.z * 100)}%
      </button>
      <button type="button" title="확대 (Ctrl +)" aria-label="확대" onClick={() => zoomAt(ZOOM_STEP)} disabled={view.z >= MAX_ZOOM} className={zoomButton}>
        +
      </button>
    </div>
  );

  return (
    <div ref={viewportRef} className="relative w-full overflow-hidden rounded-3xl bg-white shadow-card" style={{ aspectRatio: `${width} / ${height}` }}>
      <div className="absolute inset-0 origin-top-left" style={{ transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.z})` }}>
        {guideSrc && (
          <img
            ref={guideRef}
            src={guideSrc}
            alt="따라 그릴 밑그림"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full select-none transition-opacity"
            style={{ opacity: showGuide ? guideOpacity : 0 }}
          />
        )}
        {regions && (
          <>
            <canvas ref={paintRef} width={width} height={height} className="pointer-events-none absolute inset-0 h-full w-full" />
            {/* 색 위에 밑그림의 선만 다시 덮는다 (밑그림 보이기·진하기를 따른다) */}
            <canvas
              ref={linesRef}
              width={width}
              height={height}
              className="pointer-events-none absolute inset-0 h-full w-full transition-opacity"
              style={{ opacity: showGuide ? guideOpacity : 0 }}
            />
          </>
        )}
        <canvas
          ref={canvasRef}
          width={width}
          height={height}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute inset-0 h-full w-full touch-none"
          style={{ cursor: panning ? "grabbing" : idle ? "not-allowed" : picking || paintBrush?.fill ? "pointer" : CROSSHAIR_CURSOR }}
        />
      </div>

      {controlsSlot ? createPortal(zoomControls, controlsSlot) : zoomControls}
    </div>
  );
});

/**
 * 그리기 커서: 검은 십자에 흰 테두리. 운영체제 기본 십자(crosshair)는 흰 도화지 위에서 하얗게 보여 위치를 알기 어렵다.
 * 흰 바탕에서는 검은 십자로, 어두운 색 위에서는 흰 테두리로 보인다. 가운데 점이 그려지는 자리다.
 */
const CROSSHAIR_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g stroke-linecap="round"><path d="M12 2v7M12 15v7M2 12h7M15 12h7" stroke="#fff" stroke-width="4"/><path d="M12 2v7M12 15v7M2 12h7M15 12h7" stroke="#111" stroke-width="2"/></g><circle cx="12" cy="12" r="2" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>',
)}") 12 12, crosshair`;

export default TracingCanvas;
