// 그리기 화면 틀: 위 툴바 / 왼쪽 도구 막대 + 가운데 그림판 + 오른쪽 도구 패널(ToolPanel, 그 아래 정보 패널) / 아래 상태 막대.
// 1024px 미만에서는 도구 막대가 그림판 아래 가로 줄이 되고, 도구 패널은 ⚙️ 설정 버튼으로 여닫는다 (ToolDock.tsx). 그림판이 남은 폭을 다 쓴다.
// 도구 막대: 펜 · 채우기 · 브러쉬 · 특수 브러쉬 · 지우개 · 스포이드 (색칠할 수 없는 화면에서는 펜·지우개만)
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { comboText } from "../../lib/drawing/shortcuts";
import { navigate } from "../../router";
import DorobusBackdrop from "../DorobusBackdrop";
import HomeLogo from "../HomeLogo";
import { ToolbarButton, ToolbarDivider } from "../toolbar";
import { CanvasControlsSlot, NARROW_SLOT, WIDE_SLOT, type SlotLayout } from "./canvasSlots";
import { DrawingCoach, type CoachCharacter, type CoachMode } from "./DrawingCoach";
import DrawingSceneDecor, { sideCharacters, type DrawingSceneDecorMode } from "./DrawingSceneDecor";
import { RAIL_BUTTON_SIZE, RAIL_ICON_SIZE, RAIL_LABEL, ToolDock } from "./ToolDock";
import { ToolPanel } from "./ToolPanel";
import type { DrawingTools } from "./useDrawingTools";

/** 왼쪽에 떠 있는 도구 막대의 버튼. dot 이 있으면 아이콘 옆에 지금 색을 작은 점으로 보여 준다 */
export function RailButton({
  active,
  onClick,
  label,
  shortcut,
  children,
  dot,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  shortcut?: string;
  children: ReactNode;
  dot?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`relative flex shrink-0 flex-col items-center rounded-2xl font-bold transition ${RAIL_BUTTON_SIZE} ${
        active ? "bg-ink text-white shadow-card" : "text-ink-muted hover:bg-sky-soft"
      }`}
    >
      <span className={`relative leading-none ${RAIL_ICON_SIZE}`}>
        {children}
        {dot && <span className="absolute -bottom-0.5 -right-1.5 h-2.5 w-2.5 rounded-full border border-white" style={{ background: dot }} aria-hidden="true" />}
      </span>
      <span className={`${RAIL_LABEL} ${label.length > 4 ? "tracking-tight lg:text-[11px]" : ""}`}>{label}</span>
    </button>
  );
}

type DrawingShellProps = {
  tools: DrawingTools;
  /** 왼쪽 끝 버튼이 돌아갈 곳 */
  back: { path: string; label: string };
  /** 툴바 왼쪽 묶음 (제목, 굵기, 되돌리기 등) */
  toolbarStart: ReactNode;
  /** 툴바 오른쪽 묶음 (도움말, 전체 지우기, 저장 등) */
  toolbarEnd: ReactNode;
  /** 그림판 가로/세로 비율 */
  aspect: number;
  /** 아래 상태 막대 내용 */
  footer?: ReactNode;
  /** 정보 패널 (도감 카드 등). 툴바 오른쪽 위 "도감 설명" 버튼을 누르면 오른쪽 도구 패널 자리에 보인다 */
  aside?: ReactNode;
  /** 그림판 (TracingCanvas) */
  children: ReactNode;
  /** 기능과 점수 규칙을 단계별로 설명하는 안내 캐릭터 */
  coachMode?: CoachMode;
  /** 콘텐츠를 담당하는 도로버스 안내 캐릭터 */
  coachCharacter?: CoachCharacter;
  /** 도화지 바깥의 Dorobus 캐릭터 배경 */
  backgroundScene?: DrawingSceneDecorMode;
  /** 그림판 오른쪽 위 바깥 버튼 자리에 더할 버튼 (확대·축소 아래, 접힌 도움말 위. 예: AI 조언) */
  canvasExtra?: ReactNode;
};

/**
 * 그리기 화면 틀. 화면 전체를 쓰고 스크롤 없이 한 화면에 들어온다.
 *   위: 툴바 (메뉴를 누르면 굵기 조절 바, 밑그림 설정, 단축키 등이 펼쳐진다)
 *   가운데: 왼쪽 도구 막대(브러쉬/지우개) + 남은 공간을 꽉 채우는 그림판
 *   아래: 상태 막대 (점수, 도움말 등)
 */
export function DrawingShell({
  tools,
  back,
  toolbarStart,
  toolbarEnd,
  aspect,
  footer,
  aside,
  children,
  coachMode,
  coachCharacter = "codex",
  backgroundScene = "free",
  canvasExtra,
}: DrawingShellProps) {
  const { tool, setTool, paintable, paintColor } = tools;
  /** 오른쪽에 도구 패널 대신 정보 패널(도감 설명)을 보이는지 */
  const [showInfo, setShowInfo] = useState(false);
  /** 그림판 오른쪽 위 바깥의 버튼 자리: 확대·축소 버튼(TracingCanvas)과 접힌 도움말 버튼(DrawingCoach) */
  const [zoomSlot, setZoomSlot] = useState<HTMLDivElement | null>(null);
  const [coachSlot, setCoachSlot] = useState<HTMLDivElement | null>(null);
  // 그림판 옆 빈자리 폭을 재서 버튼 모양을 고른다 (canvasSlots.ts). 창 크기·그림 비율이 바뀌면 다시 잰다.
  const columnRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [slotLayout, setSlotLayout] = useState<SlotLayout>("wide");
  /** 그림판 오른쪽 빈자리 폭 (px). 안내 캐릭터 크기를 맞춘다 */
  const [sideGap, setSideGap] = useState(0);
  useEffect(() => {
    const column = columnRef.current;
    const board = boardRef.current;
    if (!column || !board) return;
    const measure = () => {
      const gap = (column.clientWidth - board.clientWidth) / 2;
      setSideGap(gap);
      setSlotLayout(gap >= WIDE_SLOT ? "wide" : gap >= NARROW_SLOT ? "narrow" : "inside");
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    observer.observe(board);
    return () => observer.disconnect();
  }, []);
  const side = sideCharacters[backgroundScene];
  /** 안내 캐릭터를 세울 만한 빈자리 폭 (px). 이보다 좁으면 숨긴다 */
  const SIDE_MIN = 90;
  /** AI 조언 말풍선이 떠 있는 동안 코덱스 도움말을 잠근다 (말풍선이 같은 자리에 겹친다) */
  const [coachLocked, setCoachLocked] = useState(false);
  const slotContext = useMemo(() => ({ slot: zoomSlot, layout: slotLayout, lockCoach: setCoachLocked }), [zoomSlot, slotLayout]);
  const infoOpen = !!aside && showInfo;
  /** 좁은 화면(1024px 미만)에서 도구 패널(또는 도감 설명)이 떠 있는지 */
  const [panelOpen, setPanelOpen] = useState(false);
  return (
    // 흰 바탕에 옅은 회색 점무늬(화이트보드 느낌), 그 위에 반투명 흰 카드와 진한 글자
    <div
      className="relative flex h-dvh flex-col gap-2 overflow-hidden bg-[#eef7ff] p-2 text-ink sm:gap-3 sm:p-3"
    >
      <DorobusBackdrop />
      <DrawingSceneDecor mode={backgroundScene} />
      <header className="relative z-30 flex flex-nowrap items-center gap-0 md:gap-1 rounded-3xl border border-white/90 bg-white/76 px-1 py-1.5 md:px-2 shadow-card backdrop-blur-sm">
        <HomeLogo textClassName="hidden xl:inline" />
        {back.path !== "/" && (
          <>
            <ToolbarDivider />
            <ToolbarButton title={back.label} onClick={() => navigate(back.path)}>
              ← <span className="hidden xl:inline">{back.label}</span>
            </ToolbarButton>
          </>
        )}
        <ToolbarDivider />
        {toolbarStart}
        <div className="ml-auto flex shrink-0 flex-nowrap items-center gap-0 md:gap-1">
          {aside && (
            <ToolbarButton
              title={infoOpen ? "그리기 도구 보기" : "도감 설명 보기"}
              onClick={() => {
                // 좁은 화면에서는 도감 설명을 켜면 떠 있는 패널로 열고, 끄면 닫는다
                setShowInfo(!infoOpen);
                setPanelOpen(!infoOpen);
              }}
            >
              {infoOpen ? "🎨" : "📖"} <span className="hidden xl:inline">{infoOpen ? "그리기 도구" : "도감 설명"}</span>
            </ToolbarButton>
          )}
          {toolbarEnd}
        </div>
      </header>

      {/* 넓은 화면: 도구 막대 | 그림판 | 도구 패널 한 줄. 좁은 화면: 그림판 위, 도구 막대 아래 (ToolDock) */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-2 sm:gap-3 lg:flex-row">
        <ToolDock
          railLabel="그리기 도구"
          panelLabel={infoOpen ? "도감 설명" : "도구 설정"}
          panelWidth={infoOpen ? "lg:w-72" : undefined}
          open={panelOpen}
          onOpenChange={setPanelOpen}
          settingsButton={
            <RailButton label={infoOpen ? "도감" : "설정"} active={panelOpen} onClick={() => setPanelOpen((v) => !v)} dot={infoOpen ? undefined : paintable ? paintColor : undefined}>
              {infoOpen ? "📖" : "⚙️"}
            </RailButton>
          }
          panel={infoOpen ? aside : <ToolPanel tools={tools} />}
          rail={
            <>
              <RailButton label="펜" shortcut={comboText(tools.keys.brush)} active={tool === "pen"} onClick={() => setTool("pen")}>
                ✏️
              </RailButton>
              {paintable && (
                <>
                  <RailButton label="채우기" active={tool === "fill"} onClick={() => setTool("fill")} dot={paintColor}>
                    🪣
                  </RailButton>
                  <RailButton label="브러쉬" active={tool === "brush"} onClick={() => setTool("brush")} dot={paintColor}>
                    🖌️
                  </RailButton>
                  <RailButton label="특수 브러쉬" active={tool === "special"} onClick={() => setTool("special")}>
                    ✨
                  </RailButton>
            </>
          )}
          <RailButton label="지우개" shortcut={comboText(tools.keys.eraser)} active={tool === "eraser"} onClick={() => setTool("eraser")}>
            🧽
          </RailButton>
          {paintable && (
            <RailButton label="스포이드" active={tool === "picker"} onClick={() => setTool("picker")}>
              💧
            </RailButton>
          )}
            </>
          }
        />
        {/* 남은 공간 안에서 비율을 지키며 그림판을 최대한 크게 */}
        <div ref={columnRef} className="flex min-h-0 min-w-0 flex-1 items-center justify-center [container-type:size]">
          <div ref={boardRef} className="relative" style={{ width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
            <CanvasControlsSlot.Provider value={slotContext}>{children}</CanvasControlsSlot.Provider>
            {/* 그림판 오른쪽 위 바깥: 확대·축소 버튼, 그 아래 접힌 도움말 버튼 (그림도 오른쪽 도구 패널도 가리지 않는다).
                빈자리가 거의 없으면 그림판 안 오른쪽 위에 둔다 */}
            <div
              className={`absolute z-10 flex flex-col gap-2 ${
                slotLayout === "inside" ? "right-2 top-2 items-end" : "left-full top-0 ml-2 items-start"
              }`}
            >
              <div ref={setZoomSlot} />
              {canvasExtra && <CanvasControlsSlot.Provider value={slotContext}>{canvasExtra}</CanvasControlsSlot.Provider>}
              <div ref={setCoachSlot} />
            </div>
            {side && slotLayout !== "inside" && sideGap >= SIDE_MIN && (
              // 안내 캐릭터: 그림판 오른쪽 빈자리 아래쪽에, 도감 그리기의 배경 캐릭터(NATY)처럼 연하게.
              // 얼굴을 빈자리 가운데에 맞추고, 빈자리보다 큰 몸은 그림판과 도구 패널 뒤로 들어간다 (-z-10, 클릭도 막지 않는다)
              <div
                className={`pointer-events-none absolute bottom-0 -z-10 hidden opacity-[0.30] md:block xl:opacity-[0.42] ${side.size}`}
                // 빈자리 가운데보다 살짝 오른쪽 (빈자리가 좁으면 덜 옮겨 얼굴이 패널에 가리지 않게)
                style={{ left: `calc(100% + ${sideGap / 2 + Math.min(48, sideGap * 0.25)}px)`, transform: `translateX(-${side.faceX * 100}%)` }}
                aria-hidden="true"
              >
                <span className={`absolute inset-[18%] rounded-full blur-3xl ${side.glow}`} />
                <img src={side.src} alt="" className="relative h-auto w-full object-contain drop-shadow-[0_18px_30px_rgba(52,95,145,0.16)]" />
              </div>
            )}
          </div>
        </div>
        {coachMode && <DrawingCoach mode={coachMode} character={coachCharacter} foldedSlot={coachSlot} compact={slotLayout !== "wide"} locked={coachLocked} />}
      </div>

      {footer && (
        <footer className="relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl border border-white/90 bg-white/76 px-3 py-1.5 shadow-card backdrop-blur-sm">{footer}</footer>
      )}
    </div>
  );
}
