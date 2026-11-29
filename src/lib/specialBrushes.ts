// 특수 브러쉬 목록과 구매 (DB special_brushes·user_brushes·users.cells, API /api/brushes).
// 그리기 화면의 오른쪽 도구 패널(components/drawing/ToolPanel.tsx)이 쓴다.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api, type BrushState } from "./api";
import { hasPattern } from "./drawing/brushPatterns";

/** 앱이 무늬를 그릴 줄 아는 브러쉬만 남긴다 (DB에 앱이 모르는 slug 가 있어도 깨지지 않게) */
const known = (r: BrushState): BrushState => ({ ...r, brushes: r.brushes.filter((b) => hasPattern(b.slug)) });

/** enabled 일 때 내 셀과 특수 브러쉬 목록을 불러온다. buy 는 산 뒤의 목록으로 바꾸고, 실패하면 오류 메시지를 담아 예외를 던진다 */
export function useSpecialBrushes(enabled: boolean) {
  const [state, setState] = useState<BrushState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    api.specialBrushes().then(
      (r) => setState(known(r)),
      (err: Error) => setError(err.message),
    );
  }, [enabled]);

  const buy = useCallback(async (slug: string) => {
    setState(known(await api.buyBrush(slug)));
    markNewBrush(slug);
  }, []);

  return { cells: state?.cells ?? null, brushes: state?.brushes ?? null, error, buy };
}

// ── 새로 산 붓 표시 (NEW) ──
// 상점에서 산 붓은 그리기 화면의 특수 브러쉬 목록에서 그 붓과 그 종류 제목에 NEW 를 붙인다.
// 그 붓을 한 번 고르면 NEW 가 사라진다. 이 브라우저에만 기억한다 (localStorage, 산 붓 slug 목록).
const NEW_KEY = "dorobus.newBrushes";
const newListeners = new Set<() => void>();
let newCache: string[] | null = null;

function readNew(): string[] {
  if (newCache) return newCache;
  try {
    const v = JSON.parse(localStorage.getItem(NEW_KEY) ?? "[]");
    newCache = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    newCache = [];
  }
  return newCache;
}

function writeNew(list: string[]) {
  newCache = list;
  localStorage.setItem(NEW_KEY, JSON.stringify(list));
  newListeners.forEach((l) => l());
}

/** 방금 산 붓에 NEW 를 붙인다 */
export function markNewBrush(slug: string) {
  const list = readNew();
  if (!list.includes(slug)) writeNew([...list, slug]);
}

/** 그 붓의 NEW 를 뗀다 (그리기 화면에서 그 붓을 골랐을 때) */
export function clearNewBrush(slug: string) {
  const list = readNew();
  if (list.includes(slug)) writeNew(list.filter((s) => s !== slug));
}

const subscribeNew = (listener: () => void) => {
  newListeners.add(listener);
  return () => {
    newListeners.delete(listener);
  };
};

/** NEW 가 붙은 붓 slug 목록 */
export function useNewBrushes() {
  return useSyncExternalStore(subscribeNew, readNew);
}
