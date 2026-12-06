// 스토리 장면 그리기 화면 (#/story/<id>). 밑그림의 흰 선을 따라 그리면 채점하고, 완료하면 기록과 그림을 저장한다.
// 이 파일은 조각을 조립하고 툴바를 구성한다. 도감 생물 그리기(pages/creatures)도 SceneAttempts 를 그대로 쓴다.
//   채점·장면 준비: useSceneScoring / 타이머·기록 저장: useRecordSubmission / 이어 그리기: lib/drawingDraft
//   점수 막대: ScoreBar / 미리보기 바꾸기 창: PreviewChoiceDialog / 저장 결과 창: SubmissionDialog / 완성 예시 창: ExampleDialog
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "../../auth";
import { DrawingShell } from "../../components/drawing/DrawingShell";
import { HistoryButtons, LineMenu, ShortcutList } from "../../components/drawing/menus";
import { ResumeDialog } from "../../components/drawing/ResumeDialog";
import { useDrawingTools } from "../../components/drawing/useDrawingTools";
import PageLayout from "../../components/PageLayout";
import { HoldToConfirmButton, MenuItem, ToolbarButton, ToolbarDivider, ToolbarMenu } from "../../components/toolbar";
import TracingCanvas, { type TracingCanvasHandle } from "../../components/TracingCanvas";
import { findScene, type Scene } from "../../data/scenes";
import { api } from "../../lib/api";
import { downloadImage } from "../../lib/download";
import { useDrawingDraft } from "../../lib/drawingDraft";
import type { Regions } from "../../lib/drawing/regions";
import { loadSceneRegions } from "../../lib/drawing/sceneAssets";
import { useSavedSetting } from "../../lib/userSettings";
import { navigate } from "../../router";
import { ExampleDialog } from "./ExampleDialog";
import { PreviewChoiceDialog } from "./PreviewChoiceDialog";
import { FILL_COMPLETE_PCT, ScoreBar } from "./ScoreBar";
import { SubmissionDialog } from "./SubmissionDialog";
import { useRecordSubmission } from "./useRecordSubmission";
import { useSceneScoring } from "./useSceneScoring";

const BACK_TO_LIST = { path: "/story", label: "장면 고르기" };
/** 흰 선 따라 그리기 완성 점수 (DB drawing_completion_score() 와 같다) */
const COMPLETE_SCORE = 80;
const CATALOG_BLOCKED_REASONS = {
  loading: "장면의 기록 저장 가능 여부를 확인하고 있어요.",
  inactive: "이 장면의 기록 저장은 아직 준비 중이에요.",
  error: "장면 목록을 불러오지 못했어요. 화면을 다시 열어 주세요.",
};

type Back = { path: string; label: string };

export default function StoryPage({ sceneId }: { sceneId: string }) {
  const scene = findScene(sceneId);
  if (!scene) {
    return (
      <PageLayout title="스토리 장면 그리기" back={BACK_TO_LIST}>
        <div className="rounded-3xl bg-white/80 p-8 text-center shadow-card">
          <p className="font-bold">찾을 수 없는 장면이에요.</p>
          <button type="button" onClick={() => navigate("/story")} className="mt-4 rounded-full bg-sky-deep px-5 py-2 text-sm font-bold text-white">
            장면 고르러 가기
          </button>
        </div>
      </PageLayout>
    );
  }
  return <SceneAttempts scene={scene} requiresActiveCatalog={scene.chapter !== "special"} />;
}

type SceneProps = {
  scene: Scene;
  requiresActiveCatalog?: boolean;
  /** 돌아갈 곳 (툴바 왼쪽 끝, 저장 결과 창) */
  back?: Back;
  /** 정보 패널 (도감 카드). 툴바의 📖 도감 설명 버튼을 누르면 오른쪽 도구 패널 자리에 보인다 */
  aside?: ReactNode;
};

/** "다시 도전"하면 그리기 화면을 통째로 새로 시작한다. */
export function SceneAttempts(props: SceneProps) {
  const [attempt, setAttempt] = useState(0);
  return <SceneDrawing key={attempt} {...props} onRetry={() => setAttempt((a) => a + 1)} />;
}

function SceneDrawing({ scene, requiresActiveCatalog, back = BACK_TO_LIST, aside, onRetry }: SceneProps & { onRetry: () => void }) {
  const canvasRef = useRef<TracingCanvasHandle>(null);
  // 따라 그리기는 채점하므로 선 끝 얇게를 쓰지 않는다 (손떨림 보정만). 같은 화면에서 구역 색칠도 한다 (채점하지 않음).
  const tools = useDrawingTools(canvasRef, { maxBrushSize: scene.maxBrushSize, brushScale: scene.brushScale, fade: false, paintable: true });
  const [regions, setRegions] = useState<Regions | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadSceneRegions(scene).then(
      (r) => !cancelled && setRegions(r),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [scene]);
  const actions = tools.canvasProps.actions;
  // 색칠 비율: 흰 선이 아닌 구역 중 칠한 곳 (%). 색칠 층은 그림판(자식)의 effect 에서 먼저 다시 그려지므로 여기서 읽으면 최신이다
  const [fillPct, setFillPct] = useState<number | null>(null);
  useEffect(() => {
    setFillPct(canvasRef.current?.fillPercent() ?? null);
  }, [actions, regions]);
  // 이어서 그리기: 장면마다 그리던 그림을 따로 저장한다.
  const draft = useDrawingDraft(`story:${scene.id}`, { actions, replaceActions: tools.replaceActions });
  const scoring = useSceneScoring(scene, actions);
  const [catalogStatus, setCatalogStatus] = useState<"loading" | "active" | "inactive" | "error">("loading");
  const catalogBlocked = requiresActiveCatalog && scene.drawingId !== undefined && catalogStatus !== "active"
    ? CATALOG_BLOCKED_REASONS[catalogStatus]
    : null;
  // 이 그림의 내 미리보기 그림 (완성했을 때 "미리보기를 바꿀까요?" 를 물을지 정한다). 저장할 때마다 다시 불러온다
  const [myPreviewKey, setMyPreviewKey] = useState<string | null>(null);
  const loadMyPreview = useCallback(() => {
    if (scene.drawingId === undefined) return;
    api.myArtworks().then(
      ({ artworks }) => setMyPreviewKey(artworks.find((a) => a.drawingId === scene.drawingId)?.imageKey ?? null),
      () => {},
    );
  }, [scene.drawingId]);
  useEffect(loadMyPreview, [loadMyPreview]);
  const record = useRecordSubmission(catalogBlocked ? undefined : scene.drawingId, loadMyPreview);
  /** 완성해서 "미리보기를 바꿀까요?" 답을 기다리는 기록 */
  const [askPreview, setAskPreview] = useState<{ score: number; fillPct: number | null; artwork: string; endedAt: number } | null>(null);
  const { expire } = useAuth();

  useEffect(() => {
    if (!requiresActiveCatalog || scene.drawingId === undefined) return;
    let active = true;
    api.drawings().then(
      ({ drawings }) => active && setCatalogStatus(drawings.some((drawing) => drawing.id === scene.drawingId && drawing.category === null) ? "active" : "inactive"),
      () => active && setCatalogStatus("error"),
    );
    return () => { active = false; };
  }, [requiresActiveCatalog, scene.drawingId]);

  // 밑그림 설정은 다른 장면을 그릴 때도 이어지도록 저장해 둔다 (lib/userSettings).
  const [showGuide, setShowGuide] = useSavedSetting("guideVisible");
  const [guideOpacityPct, setGuideOpacityPct] = useSavedSetting("guideOpacity");
  const [showExample, setShowExample] = useState(false);

  const save = (withGuide: boolean) => {
    const url = canvasRef.current?.exportImage(withGuide);
    if (url) downloadImage(url, `${scene.title}${withGuide ? "-밑그림포함" : ""}.png`);
  };

  /** 완료: 마지막 획까지 반영된 점수로 기록과 그림을 저장한다. 이어 그리기용 저장본은 남겨 두어 완료한 뒤에도 이어 그릴 수 있다. */
  const complete = () => {
    if (blockedReason || record.submission || askPreview) return;
    const latest = scoring.scoreNow();
    // 밑그림 없이 칠한 색과 그린 선만 저장한다 (리더보드에서 밑그림 위에 겹쳐 볼 수 있게)
    const artwork = canvasRef.current?.exportDrawing() ?? null;
    if (requiresActiveCatalog && !artwork) return;
    // 완료해도 그리던 그림은 지우지 않고 바로 저장해 둔다 (나중에 이어 그릴 수 있게)
    draft.saveNow();
    const fill = canvasRef.current?.fillPercent() ?? null;
    // 완성했고 이미 내 미리보기 그림이 있으면 바꿀지 먼저 묻는다 (완성 기준은 DB is_drawing_complete 와 같다)
    const completes = latest.exactScore >= COMPLETE_SCORE || (fill !== null && fill >= FILL_COMPLETE_PCT);
    if (completes && artwork && myPreviewKey) {
      setAskPreview({ score: latest.exactScore, fillPct: fill, artwork, endedAt: Date.now() });
      return;
    }
    record.submit(latest.exactScore, fill, artwork);
  };

  const choosePreview = (setPreview: boolean) => {
    if (!askPreview) return;
    record.submit(askPreview.score, askPreview.fillPct, askPreview.artwork, setPreview, askPreview.endedAt);
    setAskPreview(null);
  };

  const blockedReason = catalogBlocked ?? (
    scene.drawingId === undefined
      ? "이 장면은 아직 데이터베이스에 등록되지 않아 기록을 저장할 수 없어요."
      : !scoring.scoreReady
        ? "채점 준비 중이에요."
        : !tools.hasDrawing
          ? "그림을 그린 뒤에 완료할 수 있어요."
          : record.startedAt === null
            ? "이어 그린 그림은 한 획 더 그어야 타이머가 시작돼요."
            : null
  );

  return (
    <>
      <DrawingShell
        tools={tools}
        back={back}
        coachMode="trace"
        coachCharacter={aside ? "gochalseu" : "rico"}
        backgroundScene={aside ? "creature" : "story"}
        aspect={scene.width / scene.height}
        aside={aside}
        toolbarStart={
          <>
            <span className="min-w-0 truncate whitespace-nowrap rounded-full bg-sun px-2 py-1 md:mr-1 md:px-3 text-sm font-black text-ink" title={scene.title}>{scene.title}</span>
            <ToolbarDivider />
            <LineMenu tools={tools} />
            <ToolbarMenu title="밑그림 설정" label={<>🖼️ <span className="hidden xl:inline">밑그림</span></>}>
              {(close) => (
                <>
                  <label className="flex items-center justify-between text-sm font-bold">
                    밑그림 보이기
                    <input type="checkbox" checked={showGuide} onChange={(e) => setShowGuide(e.target.checked)} className="h-5 w-5 accent-sky-deep" />
                  </label>
                  <label className="mt-3 block text-sm font-bold">
                    진하기 {guideOpacityPct}%
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={guideOpacityPct}
                      disabled={!showGuide}
                      onChange={(e) => setGuideOpacityPct(Number(e.target.value))}
                      className="mt-2 w-full accent-sky-deep disabled:opacity-40"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      setShowExample(true);
                    }}
                    disabled={!scoring.exampleUrl}
                    className="mt-3 w-full rounded-xl bg-mint/30 py-2 text-sm font-bold hover:bg-mint/50 disabled:opacity-40"
                  >
                    완성 예시 보기
                  </button>
                </>
              )}
            </ToolbarMenu>
            <ToolbarDivider />
            <HistoryButtons tools={tools} />
          </>
        }
        toolbarEnd={
          <>
            <ToolbarMenu title="채점 방법과 단축키" label={<>❓ <span className="hidden lg:inline">도움말</span></>} alignRight>
              {() => (
                <>
                  <h2 className="mb-2 text-sm font-extrabold text-ink-muted">✏️ 이렇게 그려요</h2>
                  <p className="mb-4 text-sm font-medium leading-relaxed">
                    <b>흰색 선</b>을 따라 칠할수록 점수가 올라가요. <b>회색 부분</b>(선과 바탕)을 칠하거나 <b>같은 곳을 여러 번 덧칠</b>하거나 <b>짧게 끊어서 사각사각</b>
                    그으면 점수가 깎여요. 선 하나는 한 번에 쭉 그어 보세요!
                  </p>
                  <h2 className="mb-2 text-sm font-extrabold text-ink-muted">🎨 색칠하기</h2>
                  <p className="mb-4 text-sm font-medium leading-relaxed">
                    🪣 <b>채우기</b>는 누른 칸 전체를, 🖌️ <b>브러쉬</b>와 ✨ <b>특수 브러쉬</b>는 붓을 댄 칸 안에만 색을 칠해요. 💧 <b>스포이드</b>로 그림 속 색을 가져올 수 있어요. 색칠은 점수에 들어가지 않아요.
                  </p>
                  <h2 className="mb-2 text-sm font-extrabold text-ink-muted">⌨️ 단축키</h2>
                  <ShortcutList keys={tools.keys} />
                </>
              )}
            </ToolbarMenu>
            <HoldToConfirmButton title="전체 지우기" hintText="꾹 누르고 있으면 다 지워져요" onConfirm={tools.clearAll} disabled={!tools.hasDrawing}>
              🗑️ <span className="hidden xl:inline">전체 지우기</span>
            </HoldToConfirmButton>
            <ToolbarMenu title="그림 저장" label={<>💾 <span className="hidden md:inline">저장</span></>} alignRight primary>
              {(close) => (
                <>
                  <MenuItem
                    disabled={!tools.hasDrawing}
                    onClick={() => {
                      close();
                      save(false);
                    }}
                  >
                    그림만 저장
                  </MenuItem>
                  <MenuItem
                    disabled={!tools.hasDrawing}
                    onClick={() => {
                      close();
                      save(true);
                    }}
                  >
                    밑그림과 함께 저장
                  </MenuItem>
                  {!tools.hasDrawing && <p className="px-3 pt-1 text-xs font-medium text-ink-muted">먼저 그림을 그려 주세요.</p>}
                </>
              )}
            </ToolbarMenu>
          </>
        }
        footer={
          <ScoreBar
            result={scoring.result}
            fillPct={fillPct}
            ready={scoring.scoreReady}
            elapsedMs={record.elapsedMs}
            timerRunning={record.timerRunning}
            onComplete={complete}
            blockedReason={blockedReason}
          />
        }
      >
        <TracingCanvas
          ref={canvasRef}
          guideSrc={scoring.guideUrl}
          width={scene.width}
          height={scene.height}
          guideOpacity={guideOpacityPct / 100}
          showGuide={showGuide}
          {...tools.canvasProps}
          regions={regions}
          onStrokeStart={record.startTimer}
          onChange={scoring.handleCanvasChange}
          onDrawing={scoring.handleDrawing}
        />
      </DrawingShell>

      {draft.pending && <ResumeDialog draft={draft.pending} onResume={draft.resume} onStartNew={draft.startNew} />}

      {askPreview && myPreviewKey && (
        <PreviewChoiceDialog currentImageKey={myPreviewKey} newImage={askPreview.artwork} guideUrl={scoring.guideUrl} onChoose={choosePreview} />
      )}

      {record.submission && (
        <SubmissionDialog
          submission={record.submission}
          sceneTitle={scene.title}
          drawingId={scene.drawingId}
          back={back}
          onResend={record.resend}
          onRetry={onRetry}
          onExpire={expire}
        />
      )}

      {showExample && scoring.exampleUrl && <ExampleDialog scene={scene} exampleUrl={scoring.exampleUrl} onClose={() => setShowExample(false)} />}
    </>
  );
}
