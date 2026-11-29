// 그리기 화면(DrawingShell)과 3D 색칠하기(Paint3DPage)가 함께 쓰는 도구 자리: 도구 막대 + 도구 패널.
// 그림판이 가장 크게 보이도록 화면 폭에 따라 모양을 바꾼다.
//   lg 이상 (1024px~): 막대는 그림판 왼쪽에 세로로, 패널은 오른쪽에 붙어 늘 펼쳐져 있다.
//     이 상자는 display: contents 라서 막대와 패널이 부모 줄(그림판과 같은 줄)의 칸이 되고, order 로 왼쪽·오른쪽에 놓인다.
//   lg 미만: 막대는 그림판 아래 가로 한 줄 (+ 끝에 ⚙️ 설정 버튼). 패널은 설정 버튼을 누르면 막대 위에 떠서 열리고,
//     막대 바깥(그림판 등)을 누르면 닫힌다. 그래서 패널이 그림판 폭을 늘 차지하지 않는다.
import { useEffect, useRef, type ReactNode } from "react";

/** 도구 막대 사이 구분선 (세로 막대에서는 가로줄, 가로 막대에서는 세로줄) */
export function RailDivider() {
  return <span className="mx-0.5 h-8 w-px shrink-0 bg-sky-haze lg:mx-2 lg:my-1 lg:h-px lg:w-auto" aria-hidden="true" />;
}

/** 도구 막대 버튼 크기: 좁은 휴대폰은 아이콘만, sm~ 아이콘 + 작은 이름 (이름 길이에 맞춘 폭), lg~ 원래 크기 (RailButton, 막대 안의 메뉴 버튼이 함께 쓴다) */
export const RAIL_BUTTON_SIZE = "w-10 gap-0.5 py-2 text-[10px] sm:w-auto sm:min-w-14 sm:px-2 sm:py-1.5 lg:w-[4.5rem] lg:gap-1 lg:px-0 lg:py-3 lg:text-xs";
/** 도구 막대 버튼의 아이콘 크기 */
export const RAIL_ICON_SIZE = "text-xl lg:text-2xl";
/** 도구 막대 버튼의 이름: 좁은 휴대폰에서는 숨긴다 (버튼의 aria-label·title 로 이름을 알 수 있다) */
export const RAIL_LABEL = "hidden whitespace-nowrap sm:block";

/** 막대 위 메뉴를 막대 바깥으로 펼치는 자리: 좁은 화면은 위로, lg 이상은 오른쪽으로 */
export const RAIL_POPOVER = "bottom-full right-0 mb-2 lg:bottom-auto lg:right-auto lg:left-full lg:top-0 lg:mb-0 lg:ml-2";

const CARD = "rounded-3xl border border-white/90 shadow-card backdrop-blur-sm";

export function ToolDock({
  railLabel,
  rail,
  panelLabel,
  panel,
  panelWidth = "lg:w-56 xl:w-64",
  open,
  onOpenChange,
  settingsButton,
}: {
  /** 도구 막대 이름 (읽기 도구용) */
  railLabel: string;
  /** 도구 막대 버튼들 */
  rail: ReactNode;
  /** 패널 이름 (읽기 도구용) */
  panelLabel: string;
  /** 도구 패널 내용 */
  panel: ReactNode;
  /** lg 이상에서 패널 폭 (Tailwind 클래스) */
  panelWidth?: string;
  /** 좁은 화면에서 패널이 열려 있는지 (lg 이상은 늘 보인다) */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 좁은 화면 막대 끝의 설정 버튼 (패널을 여닫는다). lg 이상에서는 숨긴다 */
  settingsButton: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // 열려 있을 때 막대·패널 바깥을 누르면 닫는다 (그림판을 누르면 닫히면서 바로 그려진다). Esc 로도 닫는다.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onOpenChange(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={ref} className="relative z-20 order-last flex shrink-0 justify-center lg:contents">
      <nav
        aria-label={railLabel}
        className={`tool-rail relative z-20 flex max-w-full items-center gap-1 bg-white/76 p-1.5 lg:order-first lg:flex-col lg:items-stretch lg:gap-1.5 lg:self-start lg:p-2 ${CARD}`}
      >
        {rail}
        <span className="contents lg:hidden">
          <RailDivider />
          {settingsButton}
        </span>
      </nav>
      <aside
        aria-label={panelLabel}
        className={`${open ? "block" : "hidden"} absolute bottom-full right-0 z-30 mb-2 max-h-[min(62dvh,34rem)] w-[min(18rem,100%)] overflow-y-auto bg-white/95 p-4 text-ink lg:relative lg:bottom-auto lg:right-auto lg:z-20 lg:order-last lg:mb-0 lg:block lg:max-h-full lg:shrink-0 lg:self-start lg:bg-white/90 ${panelWidth} ${CARD}`}
      >
        {panel}
      </aside>
    </div>
  );
}
