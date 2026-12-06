// 도감 생물 그리기 화면 (#/creatures). 도감 정보와 내 수집 현황을 DB(GET /api/collection)에서 받아
// 동물·식물·무생물별 카드로 보여 준다. 카드 미리보기는 스토리 장면 카드와 같은 순서로 내 그림을 보여 준다:
// 그리던 그림(이어 그리기)과 완료해서 저장한 대표 그림(가장 최근에 완성한 그림, 없으면 최고 기록) 중 더 나중 것, 둘 다 없으면 밑그림
// (lib/drawing/useMyDrawingPreviews.ts, 대표 그림은 GET /api/drawings/mine).
// 수집(완성)한 생물은 "수집 완료" 도장을 찍는다.
import { useEffect, useState } from "react";
import { useAuth } from "../../auth";
import PageLayout from "../../components/PageLayout";
import { CATEGORY_LABELS, creatureGuide, creatureScenes, findCreatureScene, localCreatureCatalog, type CreatureCategory } from "../../data/creatures";
import { api, ApiError, type CreatureEntry } from "../../lib/api";
import { draftKeyOf, useMyDrawingPreviews, type MyArtworkRef } from "../../lib/drawing/useMyDrawingPreviews";
import { formatScore } from "../../lib/format";
import { navigate } from "../../router";

const LOCAL_CREATURES: CreatureEntry[] = localCreatureCatalog.map((creature) => ({
  ...creature,
  summary: "",
  facts: [],
  tips: [],
  sources: [],
  collected: false,
  recordId: null,
  imageKey: null,
  bestScore: null,
  bestDurationMs: null,
}));

type MyPreview = { url: string; kind: "draft" | "artwork" } | null;

function CreatureCard({ creature, myPreview, inProgress }: { creature: CreatureEntry; myPreview: MyPreview; inProgress: boolean }) {
  const guide = creatureGuide(creature.slug);
  return (
    <button
      type="button"
      onClick={() => navigate(`/creatures/${creature.slug}`)}
      className="group overflow-hidden rounded-3xl border border-white/90 bg-white/80 text-left shadow-card transition hover:-translate-y-0.5 hover:bg-white hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-sky-deep"
    >
      {/* 밑그림 비율이 저마다 달라서 남는 칸은 밑그림 바탕과 같은 회색으로 (내 그림 미리보기는 흰 바탕 위에 그려지므로 흰색) */}
      <span className={`relative block ${myPreview ? "bg-white" : "bg-[#b6b6b6]"}`} style={{ aspectRatio: "4 / 3" }}>
        {myPreview ? (
          <img
            src={myPreview.url}
            alt={myPreview.kind === "draft" ? `그리던 ${creature.name}` : `내가 그린 ${creature.name}`}
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : (
          guide && <img src={guide} alt="" className="absolute inset-0 h-full w-full object-contain" />
        )}
        {creature.collected && (
          <span className="absolute right-2 top-2 rotate-6 rounded-full border-2 border-emerald-600 bg-white/90 px-2 py-0.5 text-[11px] font-black text-emerald-700">
            수집 완료
          </span>
        )}
      </span>
      <span className="flex items-center justify-between gap-2 px-3 py-2">
        <strong className="truncate text-sm font-extrabold">{creature.name}</strong>
        <span className="shrink-0 text-xs font-bold text-ink-muted">
          {inProgress ? "이어 그리기 →" : creature.collected && creature.bestScore !== null ? `${formatScore(creature.bestScore)}점` : "그리기 →"}
        </span>
      </span>
    </button>
  );
}

export default function CreatureListPage() {
  const { expire } = useAuth();
  const [creatures, setCreatures] = useState<CreatureEntry[] | null>(null);
  const [usingLocalCatalog, setUsingLocalCatalog] = useState(false);

  useEffect(() => {
    api.collection().then(
      (r) => setCreatures(r.creatures),
      (e: unknown) => {
        if (e instanceof ApiError && e.status === 401) return expire();
        setCreatures(LOCAL_CREATURES);
        setUsingLocalCatalog(true);
      },
    );
  }, [expire]);

  const collected = creatures?.filter((c) => c.collected).length ?? 0;
  // 내 대표 그림 (경로와 완료 시각. 못 불러오면 밑그림만 보여 준다)
  const [artworks, setArtworks] = useState<Map<number, MyArtworkRef>>(new Map());
  useEffect(() => {
    api.myArtworks().then(
      (r) => setArtworks(new Map(r.artworks.map((a) => [a.drawingId, { imageKey: a.imageKey, lastPlayedAt: Date.parse(a.lastPlayedAt) }]))),
      () => {},
    );
  }, []);
  const { drafts, preview } = useMyDrawingPreviews(creatureScenes, artworks);
  const cardPreview = (c: CreatureEntry) => {
    const scene = findCreatureScene(c.slug);
    return { myPreview: scene ? preview(scene) : null, inProgress: !!scene && drafts.has(draftKeyOf(scene)) };
  };

  return (
    <PageLayout title="도감 생물 그리기" wide>
      <section className="mb-5 grid overflow-hidden rounded-3xl border border-emerald-100 bg-white/85 shadow-card sm:grid-cols-[1fr_180px]">
        <div className="p-5 sm:p-7">
          <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-700">고찰스의 생태 연구 임무</span>
          <h2 className="mt-3 text-2xl font-black tracking-[-0.03em]">관찰한 생물을 그림으로 기록해 주세요!</h2>
          <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-ink-muted">
            생물 지식은 풍부하지만 그림에는 자신 없는 고찰스를 도와 동물·식물·공룡의 특징을 생생하게 그려 주세요. 완성한 그림은 도로랜드 생태도감에 차곡차곡 수집됩니다.
          </p>
          <p className="mt-3 text-sm font-black text-emerald-700">“내 완벽한 관찰 도감에는 너희의 생생한 그림이 꼭 필요해!”</p>
        </div>
        <div className="relative hidden min-h-44 overflow-hidden bg-emerald-50 sm:block" aria-hidden="true">
          <span className="absolute inset-8 rounded-full bg-emerald-200/50 blur-2xl" />
          <img src="/assets/dorobus/drawing/gochalseu-drawing-pose.png" alt="" className="relative h-full w-full object-contain object-bottom p-2 drop-shadow-lg" />
        </div>
      </section>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-ink-muted">생물을 골라 따라 그리고 완료하면 내 도감에 등록돼요!</p>
        {creatures && (
          <span className="rounded-full bg-white/80 px-4 py-1.5 text-sm font-black shadow-sm">
            📗 수집 {collected} / {creatures.length}
          </span>
        )}
      </div>

      {usingLocalCatalog && (
        <p className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          로컬 미리보기 모드예요. 생물을 골라 그리기는 할 수 있지만, 수집 기록·작품 저장·랭킹은 DB 서버가 연결되면 활성화돼요.
        </p>
      )}
      {!creatures && <p className="py-10 text-center text-sm font-bold text-ink-muted">도감을 불러오는 중…</p>}
      {creatures && creatures.length === 0 && (
        <p className="rounded-2xl bg-white/80 px-4 py-6 text-center text-sm font-bold text-ink-muted">
          도감에 생물이 없어요. 터미널에서 pnpm db:migrate 를 실행해 주세요.
        </p>
      )}

      {creatures && creatures.length > 0 && (
        <div className="space-y-6">
          {(Object.keys(CATEGORY_LABELS) as CreatureCategory[]).map((category) => {
            const list = creatures.filter((c) => c.category === category);
            if (!list.length) return null;
            return (
              <section key={category}>
                <h2 className="mb-2 text-lg font-black tracking-[-0.02em]">
                  {CATEGORY_LABELS[category]}{" "}
                  <span className="text-sm font-bold text-ink-muted">
                    {list.filter((c) => c.collected).length} / {list.length}
                  </span>
                </h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {list.map((c) => (
                    <CreatureCard key={c.slug} creature={c} {...cardPreview(c)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* 목록 맨 아래: 도감에 없는 그림은 직접 만든다 */}
      {/* 캐릭터 그리기의 "AI 밑그림"으로 간다 (?ai=1 이면 입력 칸이 바로 열린다) */}
      <button
        type="button"
        onClick={() => navigate("/character?ai=1")}
        className="mt-8 flex w-full items-center justify-between gap-3 rounded-3xl border-2 border-dashed border-sky-deep/40 bg-white/80 px-5 py-4 text-left shadow-card transition hover:-translate-y-0.5 hover:border-sky-deep hover:bg-white focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-sky-deep"
      >
        <span className="flex items-center gap-3">
          <span className="text-3xl" aria-hidden="true">🪄</span>
          <span>
            <strong className="block text-base font-black">원하는 그림이 없나요? 직접 만들어보세요!</strong>
            <span className="text-sm font-medium text-ink-muted">그리고 싶은 것을 글로 적으면 AI가 따라 그릴 밑그림을 만들어 줘요.</span>
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-sky-deep px-4 py-2 text-sm font-extrabold text-white">만들러 가기 →</span>
      </button>
    </PageLayout>
  );
}
