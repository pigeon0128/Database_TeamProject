// 리더보드 화면 (#/leaderboard?drawing=<id>). 그림(장면)별로 사람마다 최고 기록 1개를 순위로 보여 준다.
// 일치율이 높은 순, 같으면 빨리 그린 순. 내 기록이 10위 밖이면 표 아래에 따로 보여 준다. 데이터는 API 서버(server/)에서 받는다.
// 기록마다 그린 그림이 있으면(user_artworks.image_key 경로의 파일) 썸네일로 보여 주고, 누르면 밑그림과 겹쳐 크게 본다.
// 위쪽에서 "스토리 장면 그리기 / 도감 생물 그리기"를 고르고, 도감은 동물·식물·무생물별 이름 목록에서 그림을 고른다.
// 스토리는 장면이 많아서 챕터 줄에서 챕터를 먼저 고르고, 그 아래 장면 줄에서 그 챕터의 장면만 골라 본다.
// 순위표 오른쪽 위의 학년 버튼(전체 / 초등 1~6학년 / 중등 1~3학년)으로 학년별 순위를 고른다.
import { useCallback, useEffect, useRef, useState } from "react";
import PageLayout from "../components/PageLayout";
import { useAuth } from "../auth";
import { CATEGORY_LABELS, localCreatureCatalog, type CreatureCategory } from "../data/creatures";
import { findDrawingScene } from "../data/drawings";
import { scenes, storyChapters, type Scene } from "../data/scenes";
import { api, artworkUrl, type Drawing, type LeaderboardEntry } from "../lib/api";
import { formatDate, formatDuration, formatScore } from "../lib/format";
import { loadScenePreview } from "../lib/drawing/sceneAssets";
import { navigate, usePath } from "../router";

const LIMIT = 10;
const MEDALS = ["🥇", "🥈", "🥉"];

/** 학년 고르기 목록. 0 = 전체, 1~6 = 초등 1~6학년, 7~9 = 중등 1~3학년 (DB users.grade와 같은 값) */
const GRADES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
type Grade = (typeof GRADES)[number];
/** 학년 고르기 창의 가로 줄: 줄 이름과 그 줄의 학년들 */
const GRADE_ROWS: { label: string; grades: Grade[] }[] = [
  { label: "", grades: [0] },
  { label: "초등", grades: [1, 2, 3, 4, 5, 6] },
  { label: "중등", grades: [7, 8, 9] },
];
const gradeLabel = (grade: Grade) => (grade === 0 ? "전체" : grade <= 6 ? `초등 ${grade}학년` : `중등 ${grade - 6}학년`);

/** 학년 고르기 버튼: 누르면 전체·초등 1~6학년·중등 1~3학년 목록이 펼쳐진다. 바깥을 누르거나 Esc를 누르면 닫힌다 */
function GradePicker({ grade, onChange }: { grade: Grade; onChange: (grade: Grade) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKeyDown = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold transition ${grade === 0 ? "bg-sky-soft hover:bg-sky-haze" : "bg-sun/50 hover:bg-sun/70"}`}
      >
        🎓 {gradeLabel(grade)}
        <span aria-hidden="true" className={`text-xs transition ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && (
        // 세로로 길게 늘어지지 않게 가로 줄로 편다: 전체 / 초등 1~6 / 중등 1~3
        <div role="listbox" aria-label="학년별 순위" className="absolute right-0 top-full z-20 mt-2 flex w-max max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-2xl border border-sky-haze bg-white p-3 shadow-card-hover">
          {GRADE_ROWS.map(({ label, grades }) => (
            <div key={label} role="group" aria-label={label || undefined} className="flex flex-wrap items-center gap-1.5">
              <span aria-hidden="true" className="w-8 shrink-0 text-xs font-bold text-ink-muted">{label}</span>
              {grades.map((g) => (
                <button
                  key={g}
                  type="button"
                  role="option"
                  aria-selected={g === grade}
                  aria-label={gradeLabel(g)}
                  onClick={() => {
                    onChange(g);
                    setOpen(false);
                  }}
                  className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-bold transition ${g === grade ? "bg-sky-deep text-white" : "bg-sky-soft text-ink hover:bg-sky-haze"}`}
                >
                  {g === 0 ? "전체" : g <= 6 ? `${g}학년` : `${g - 6}학년`}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** 앱의 장면 제목이 있으면 그것을, 없으면 DB 제목을 쓴다. */
const drawingTitle = (d: Drawing) => findDrawingScene(d.id)?.title ?? d.title;

type Board = { top: LeaderboardEntry[]; me: LeaderboardEntry | null };

const LOCAL_DRAWINGS: Drawing[] = [
  ...scenes.flatMap((scene, index) =>
    scene.drawingId && scene.chapter === "special"
      ? [{ id: scene.drawingId, title: scene.title, referenceImageKey: "", order: index + 1, chapter: { id: 1, title: "스토리", order: 1 }, category: null }]
      : [],
  ),
  ...localCreatureCatalog.map((creature, index) => ({
    id: creature.drawingId,
    title: creature.name,
    referenceImageKey: "",
    order: index + 1,
    chapter: { id: 2, title: "도감", order: 2 },
    category: creature.category,
  })),
];

/** 기록의 그림: 흐린 밑그림 위에 그린 선을 겹친 작은 그림. 누르면 크게 본다 */
function Thumbnail({ entry, guideUrl, aspect, onOpen }: { entry: LeaderboardEntry; guideUrl: string | null; aspect: number; onOpen: () => void }) {
  if (!entry.imageKey) return <span className="text-xs font-semibold text-ink-muted">없음</span>;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${entry.nickname}의 그림 크게 보기`}
      className="relative block w-14 overflow-hidden rounded-xl border border-sky-haze bg-white transition hover:ring-2 hover:ring-sky-deep sm:w-24"
      style={{ aspectRatio: aspect }}
    >
      {guideUrl && <img src={guideUrl} alt="" className="absolute inset-0 h-full w-full opacity-30" />}
      <img src={artworkUrl(entry.imageKey)} alt={`${entry.nickname}의 그림`} loading="lazy" className="absolute inset-0 h-full w-full" />
    </button>
  );
}

/** 그림 크게 보기: 밑그림을 켜고 끌 수 있다 */
function ArtworkViewer({ entry, scene, guideUrl, onClose }: { entry: LeaderboardEntry; scene: Scene | undefined; guideUrl: string | null; onClose: () => void }) {
  const [showGuide, setShowGuide] = useState(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${entry.nickname}의 그림`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm"
    >
      <figure className="w-full max-w-4xl overflow-hidden rounded-3xl bg-white shadow-card-hover" onClick={(e) => e.stopPropagation()}>
        <div className="relative w-full bg-white" style={{ aspectRatio: scene ? scene.width / scene.height : undefined }}>
          {showGuide && guideUrl && <img src={guideUrl} alt="" className="absolute inset-0 h-full w-full opacity-50" />}
          {entry.imageKey && (
            <img src={artworkUrl(entry.imageKey)} alt={`${entry.nickname}의 그림`} className={scene ? "absolute inset-0 h-full w-full" : "w-full"} />
          )}
        </div>
        <figcaption className="flex flex-wrap items-center justify-between gap-3 p-4">
          <span className="text-sm font-bold">
            {MEDALS[entry.ranking - 1] ?? `${entry.ranking}위`} {entry.nickname} · {formatScore(entry.score)}점 · {formatDuration(entry.durationMs)}
          </span>
          <span className="flex items-center gap-3">
            {guideUrl && (
              <label className="flex items-center gap-2 text-sm font-bold">
                밑그림 같이 보기
                <input type="checkbox" checked={showGuide} onChange={(e) => setShowGuide(e.target.checked)} className="h-5 w-5 accent-sky-deep" />
              </label>
            )}
            <button type="button" onClick={onClose} className="rounded-full bg-ink px-4 py-2 text-sm font-bold text-white">
              닫기
            </button>
          </span>
        </figcaption>
      </figure>
    </div>
  );
}

type RowProps = { entry: LeaderboardEntry; isMe: boolean; guideUrl: string | null; aspect: number; onOpen: () => void };

function Row({ entry, isMe, guideUrl, aspect, onOpen }: RowProps) {
  return (
    <tr className={isMe ? "bg-sun/30" : "odd:bg-white/50"}>
      <td className="py-3 pl-4 pr-2 text-center text-lg font-black tabular-nums">{MEDALS[entry.ranking - 1] ?? entry.ranking}</td>
      <td className="px-2 py-3 font-extrabold">
        {entry.nickname}
        {isMe && <span className="ml-2 rounded-full bg-sky-deep px-2 py-0.5 text-[11px] font-black text-white">나</span>}
      </td>
      <td className="px-2 py-3 text-right font-black tabular-nums text-sky-deep">{formatScore(entry.score)}</td>
      <td className="px-2 py-3 text-right font-semibold tabular-nums">{formatDuration(entry.durationMs)}</td>
      <td className="hidden py-3 pl-2 pr-2 text-right text-sm font-medium text-ink-muted sm:table-cell">{formatDate(entry.playedAt)}</td>
      <td className="py-2 pl-1 pr-3 sm:pl-2 sm:pr-4">
        <Thumbnail entry={entry} guideUrl={guideUrl} aspect={aspect} onOpen={onOpen} />
      </td>
    </tr>
  );
}

type StoryChapterGroup = { key: string; label: string; title: string; drawings: Drawing[] };

/** 스토리 장면을 챕터별로 묶는다. 챕터 순서와 이름은 앱의 storyChapters를 따르고, 앱에 없는 장면은 DB 챕터로 묶는다 */
function groupStoriesByChapter(stories: Drawing[]): StoryChapterGroup[] {
  const groups = new Map<string, StoryChapterGroup & { order: number }>();
  for (const d of stories) {
    const appChapterId = findDrawingScene(d.id)?.chapter;
    const appIndex = storyChapters.findIndex((c) => c.id === appChapterId);
    const appChapter = appIndex >= 0 ? storyChapters[appIndex] : undefined;
    const key = appChapter?.id ?? `db-${d.chapter.id}`;
    let group = groups.get(key);
    if (!group) {
      group = appChapter
        ? { key, label: appChapter.label, title: appChapter.title, drawings: [], order: appIndex }
        : { key, label: d.chapter.title, title: "", drawings: [], order: storyChapters.length + d.chapter.order };
      groups.set(key, group);
    }
    group.drawings.push(d);
  }
  return [...groups.values()].sort((a, b) => a.order - b.order);
}

const pickButton = (active: boolean) =>
  `rounded-full px-4 py-2 text-sm font-bold shadow-sm transition ${active ? "bg-sky-deep text-white" : "bg-white/80 text-ink hover:bg-white"}`;

/**
 * 스토리 장면 고르기: 위 줄은 챕터, 아래 줄은 고른 챕터의 장면.
 * 고른 챕터는 지금 보는 장면(?drawing=)에서 정해지고, 챕터를 누르면 그 챕터의 첫 장면으로 간다.
 * 챕터가 하나뿐이면 챕터 줄은 숨긴다.
 */
function StoryPicker({ stories, selected, go }: { stories: Drawing[]; selected: Drawing | null; go: (d: Drawing | undefined) => void }) {
  const groups = groupStoriesByChapter(stories);
  const current = groups.find((g) => g.drawings.some((d) => d.id === selected?.id)) ?? groups[0];
  if (!current) return null;

  return (
    <div className="space-y-3 rounded-3xl bg-white/60 p-3">
      {groups.length > 1 && (
        <>
          <div className="flex items-start gap-2">
            <span className="w-10 shrink-0 pt-2 text-sm font-black text-ink-muted">챕터</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="챕터">
              {groups.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={g.key === current.key}
                  title={g.title || undefined}
                  onClick={() => g.key !== current.key && go(g.drawings[0])}
                  className={pickButton(g.key === current.key)}
                >
                  {g.label}
                  {g.title && <span className="hidden font-semibold sm:inline"> {g.title}</span>}
                </button>
              ))}
            </div>
          </div>
          <div className="border-t border-sky-haze" />
        </>
      )}
      <div className="flex items-start gap-2">
        <span className="w-10 shrink-0 pt-2 text-sm font-black text-ink-muted">장면</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={current.title ? `${current.label} ${current.title} 장면` : "장면"}>
          {current.drawings.map((d) => (
            <button key={d.id} type="button" aria-pressed={d.id === selected?.id} onClick={() => go(d)} className={pickButton(d.id === selected?.id)}>
              {drawingTitle(d)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 그림 고르기: 큰 버튼 두 개(스토리 / 도감)와 그 아래 그림 목록. 고른 그림은 주소(?drawing=)에 남는다 */
function DrawingPicker({ drawings, selected }: { drawings: Drawing[]; selected: Drawing | null }) {
  const stories = drawings.filter((d) => d.category === null);
  const creatures = drawings.filter((d) => d.category !== null);
  const creatureMode = !!selected && selected.category !== null;
  const go = (d: Drawing | undefined) => d && navigate(`/leaderboard?drawing=${d.id}`);
  const modes = [
    { key: "story", label: "📖 스토리 장면 그리기", active: !creatureMode, first: stories[0] },
    { key: "creature", label: "📗 도감 생물 그리기", active: creatureMode, first: creatures[0] },
  ];

  return (
    <div className="mb-4">
      <div className="mb-3 grid grid-cols-2 gap-3" role="tablist" aria-label="그리기 종류">
        {modes.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={m.active}
            disabled={!m.first}
            onClick={() => !m.active && go(m.first)}
            className={`rounded-3xl px-5 py-4 text-base font-black shadow-card transition sm:text-lg ${
              m.active ? "bg-sky-deep text-white" : "bg-white/80 text-ink hover:-translate-y-0.5 hover:bg-white"
            } disabled:opacity-40`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {creatureMode ? (
        <div className="space-y-2 rounded-3xl bg-white/60 p-3">
          {(Object.keys(CATEGORY_LABELS) as CreatureCategory[]).map((category) => {
            const list = creatures.filter((d) => d.category === category);
            if (!list.length) return null;
            return (
              <div key={category} className="flex flex-wrap items-center gap-2">
                <span className="w-14 shrink-0 text-sm font-black text-ink-muted">{CATEGORY_LABELS[category]}</span>
                {list.map((d) => (
                  <button key={d.id} type="button" aria-pressed={d.id === selected?.id} onClick={() => go(d)} className={pickButton(d.id === selected?.id)}>
                    {drawingTitle(d)}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <StoryPicker stories={stories} selected={selected} go={go} />
      )}
    </div>
  );
}

export default function LeaderboardPage() {
  const { user } = useAuth();
  const query = new URLSearchParams(usePath().split("?")[1] ?? "");
  const requested = Number(query.get("drawing")) || null;

  const [drawings, setDrawings] = useState<Drawing[] | null>(null);
  const [result, setResult] = useState<{ requestKey: string; board: Board | null } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [usingLocalData, setUsingLocalData] = useState(false);
  const [grade, setGrade] = useState<Grade>(0);
  const [gradeLeaderboardEnabled, setGradeLeaderboardEnabled] = useState(false);
  const gradePending = grade !== 0 && !gradeLeaderboardEnabled;

  useEffect(() => {
    api.drawings().then(
      (r) => {
        setDrawings(r.drawings);
        setGradeLeaderboardEnabled(r.gradeLeaderboardEnabled === true);
      },
      () => {
        setDrawings(LOCAL_DRAWINGS);
        setUsingLocalData(true);
      },
    );
  }, []);

  const requestedDrawingUnavailable = requested !== null && drawings !== null && !drawings.some((d) => d.id === requested);
  const selected = (requested === null ? drawings?.[0] : drawings?.find((d) => d.id === requested)) ?? null;
  const drawingId = selected?.id;
  const requestKey = JSON.stringify([drawingId, grade, user?.id, refresh]);
  const currentResult = result?.requestKey === requestKey ? result : null;
  const board = currentResult?.board ?? null;
  const loading = !!drawingId && !gradePending && !currentResult;

  useEffect(() => {
    if (!drawingId || gradePending) return;
    let active = true;
    api.leaderboard(drawingId, LIMIT, grade).then(
      (board) => active && setResult({ requestKey, board }),
      () => active && setResult({ requestKey, board: null }),
    );
    return () => { active = false; };
  }, [drawingId, grade, gradePending, requestKey]);

  const scene = selected ? findDrawingScene(selected.id) : undefined;
  const aspect = scene ? scene.width / scene.height : 4 / 3;
  const sceneChapter = selected?.category === null ? storyChapters.find((c) => c.id === scene?.chapter) : undefined;

  // 그림 썸네일과 크게 보기에 깔 밑그림 (장면 고르기 화면과 같은 이미지)
  const [guideUrl, setGuideUrl] = useState<string | null>(null);
  useEffect(() => {
    setGuideUrl(null);
    if (!scene) return;
    let alive = true;
    loadScenePreview(scene).then((p) => alive && setGuideUrl(p.guideUrl), () => {});
    return () => {
      alive = false;
    };
  }, [scene]);

  const [viewing, setViewing] = useState<LeaderboardEntry | null>(null);
  const closeViewer = useCallback(() => setViewing(null), []);
  const meOutsideTop = board?.me && board.me.ranking > LIMIT ? board.me : null;

  return (
    <PageLayout title="리더보드 확인하기">
      {usingLocalData && (
        <p className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          로컬 미리보기 모드예요. 그림 종류는 선택할 수 있지만, 순위와 작품 기록은 DB 서버가 연결되면 표시돼요.
        </p>
      )}
      {drawings && drawings.length > 0 && <DrawingPicker drawings={drawings} selected={selected} />}

      <section className="rounded-3xl border border-white/90 bg-white/80 shadow-card">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-haze px-5 py-4">
          <div>
            {sceneChapter && (
              <p className="text-xs font-bold text-sky-deep">
                {sceneChapter.label} · {sceneChapter.title}
              </p>
            )}
            <h2 className="text-lg font-black">{selected ? drawingTitle(selected) : "리더보드"}</h2>
            <p className="text-xs font-semibold text-ink-muted">{grade !== 0 && `${gradeLabel(grade)} · `}사람마다 최고 기록 1개 · 일치율이 높은 순, 같으면 빨리 그린 순</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {selected && (
              <button
                type="button"
                onClick={() => setRefresh((n) => n + 1)}
                disabled={loading || gradePending}
                className="rounded-full bg-sky-soft px-4 py-2 text-sm font-bold hover:bg-sky-haze disabled:opacity-50"
              >
                ↻ 새로고침
              </button>
            )}
            {selected && <GradePicker grade={grade} onChange={setGrade} />}
            {scene && (
              <button
                type="button"
                onClick={() =>
                  navigate(selected?.category === null ? `/story/${scene.id}` : `/creatures/${scene.id.replace(/^creature-/, "")}`)
                }
                className="rounded-full bg-sky-deep px-4 py-2 text-sm font-bold text-white hover:brightness-110"
              >
                ✏️ 이 장면 그리기
              </button>
            )}
          </div>
        </header>

        {/* 표 모서리는 여기서 둥글게 자른다 (section 전체를 자르면 학년 목록이 잘린다) */}
        <div className="overflow-hidden rounded-b-3xl">
        {drawings && drawings.length === 0 ? (
          <p className="p-10 text-center font-bold text-ink-muted">데이터베이스에 등록된 그림이 없어요.</p>
        ) : requestedDrawingUnavailable ? (
          <p className="p-10 text-center font-bold text-ink-muted">이 장면의 순위는 아직 볼 수 없어요. 다른 그림을 골라 주세요.</p>
        ) : gradePending ? (
          <div className="p-10 text-center">
            <p className="text-3xl" aria-hidden="true">🎓</p>
            <p className="mt-3 font-black text-ink">{gradeLabel(grade)} 순위는 준비 중이에요</p>
            <p className="mt-1 text-sm font-semibold text-ink-muted">공개가 시작되면 학년별 순위를 볼 수 있어요.</p>
            <button type="button" onClick={() => setGrade(0)} className="mt-4 rounded-full bg-sky-deep px-4 py-2 text-sm font-bold text-white hover:brightness-110">
              전체 순위 보기
            </button>
          </div>
        ) : currentResult && !board ? (
          <p role="alert" className="p-10 text-center font-bold text-ink-muted">순위를 불러오지 못했어요. 새로고침해 주세요.</p>
        ) : !board ? (
          <p className="p-10 text-center font-bold text-ink-muted">불러오는 중…</p>
        ) : board.top.length === 0 ? (
          <p className="p-10 text-center font-bold text-ink-muted">아직 기록이 없어요. 첫 번째 주인공이 되어 보세요! ✏️</p>
        ) : (
          <table className={`w-full transition-opacity ${loading ? "opacity-50" : ""}`}>
            <thead>
              <tr className="text-xs font-extrabold text-ink-muted">
                <th className="w-16 py-2 pl-4 pr-2">순위</th>
                <th className="px-2 py-2 text-left">아이디</th>
                <th className="px-2 py-2 text-right">일치율</th>
                <th className="px-2 py-2 text-right">걸린 시간</th>
                <th className="hidden py-2 pl-2 pr-2 text-right sm:table-cell">날짜</th>
                <th className="py-2 pl-2 pr-4 text-left">그림</th>
              </tr>
            </thead>
            <tbody>
              {board.top.map((e) => (
                <Row key={e.userId} entry={e} isMe={e.userId === user?.id} guideUrl={guideUrl} aspect={aspect} onOpen={() => setViewing(e)} />
              ))}
              {meOutsideTop && (
                <>
                  <tr>
                    <td colSpan={6} className="py-1 text-center text-ink-muted">
                      ⋮
                    </td>
                  </tr>
                  <Row entry={meOutsideTop} isMe guideUrl={guideUrl} aspect={aspect} onOpen={() => setViewing(meOutsideTop)} />
                </>
              )}
            </tbody>
          </table>
        )}
        </div>
      </section>

      {viewing && <ArtworkViewer entry={viewing} scene={scene} guideUrl={guideUrl} onClose={closeViewer} />}

      {board && !board.me && !gradePending && (
        <p className="mt-3 text-center text-sm font-semibold text-ink-muted">아직 이 장면의 내 기록이 없어요.</p>
      )}
    </PageLayout>
  );
}
