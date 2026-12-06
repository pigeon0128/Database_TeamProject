// 그림 고르기 카드(스토리 장면, 도감 생물)의 "내 그림" 미리보기.
// 그리던 그림(이어 그리기 저장본)과 미리보기 그림(대표 그림) 중 하나를 보여 준다. 둘 다 없으면 카드가 처음 미리보기를 보여 준다.
// 완료해도 이어 그리기 저장본은 남으므로(StoryPage), 마지막으로 완료한 뒤 더 그리지 않았으면 미리보기 그림,
// 이어서 더 그렸으면 그리던 그림이 보인다. ("미리보기를 바꿀까요?" 에서 아니요를 눌렀어도 이전 미리보기 그림이 보인다)
// 미리보기 그림은 완성했을 때 고른 그림, 고른 적이 없으면 가장 최근에 완성한 그림이다 (DB v_best_saved_artworks).
// 둘 다 그리기 화면처럼 흰 바탕 → 밑그림(사용자의 밑그림 진하기) 위에 겹친 이미지로 만든다 (sceneAssets.ts).
// 만든 미리보기는 장면 id 마다 캐시해 두고, 챕터를 바꾸거나 화면을 떠났다 와도 다시 만들지 않는다.
import { useEffect, useState } from "react";
import type { Scene } from "../../data/scenes";
import { artworkUrl } from "../api";
import { draftKeys, loadDraft } from "../drawingDraft";
import { useSavedSetting } from "../userSettings";
import { renderArtworkPreview, renderDraftPreview } from "./sceneAssets";

/** 그리던 그림 저장본의 키 (그리기 화면 StoryPage 가 쓰는 키와 같다. 도감 생물도 story:creature-<slug>) */
export const draftKeyOf = (scene: Scene) => `story:${scene.id}`;

/** 내 미리보기 그림: 저장한 그림 경로와 이 그림을 마지막으로 완료한 시각 (GET /api/drawings/mine 의 lastPlayedAt) */
export type MyArtworkRef = { imageKey: string; lastPlayedAt: number };

/**
 * 완료할 때 그리던 그림도 바로 저장하는데, 기록 저장과 거의 동시라 저장 시각이 완료 시각보다 조금 늦을 수 있다.
 * 그리던 그림이 마지막 완료 시각보다 이만큼(ms) 넘게 나중에 저장됐을 때만 "완료한 뒤 더 그렸다"고 본다.
 * ("미리보기를 바꿀까요?" 창에서 답하는 동안 저장된 그리던 그림도 같은 때로 보도록 넉넉히 잡는다)
 */
const SAME_TIME_MS = 5000;

/**
 * 그리던 그림 미리보기 캐시 (장면 id → 미리보기).
 * sig(저장 시각과 밑그림 진하기)가 바뀌었을 때만 새로 만들고, 그동안은 이전 미리보기를 그대로 보여 준다.
 */
const draftPreviewCache = new Map<string, { sig: string; url: string | null; pending: Promise<string | null> | null }>();
/** 마지막으로 불러온 그리던 그림 목록 (다시 들어왔을 때 "이어 그리기" 표시를 바로 보여 주려고) */
let lastDrafts = new Map<string, number>();
/**
 * 완료한 그림 미리보기 캐시 (장면 id → 미리보기). sig(그림 경로와 밑그림 진하기)가 바뀔 때만 새로 만든다.
 * 다시 완성해서 대표 그림이 바뀌면 경로가 바뀌므로 새로 만든다.
 */
const artworkPreviewCache = new Map<string, { sig: string; url: Promise<string | null> }>();

function loadDraftPreview(scene: Scene, savedAt: number, guideOpacity: number): Promise<string | null> {
  const sig = `${savedAt}|${guideOpacity}`;
  const previous = draftPreviewCache.get(scene.id);
  if (previous?.sig === sig) return previous.pending ?? Promise.resolve(previous.url);
  const entry = { sig, url: previous?.url ?? null, pending: null as Promise<string | null> | null };
  entry.pending = loadDraft(draftKeyOf(scene))
    .then((draft) => (draft ? renderDraftPreview(scene, draft.strokes, guideOpacity) : null))
    .then(
      (url) => {
        // 그사이 더 새 요청이 들어왔으면 이 결과는 버린다
        if (draftPreviewCache.get(scene.id) !== entry) {
          if (url) URL.revokeObjectURL(url);
          return entry.url;
        }
        if (entry.url && entry.url !== url) URL.revokeObjectURL(entry.url);
        entry.url = url;
        entry.pending = null;
        return url;
      },
      (error) => {
        // 실패하면 다음에 다시 시도한다 (이전 미리보기는 남겨 둔다)
        if (draftPreviewCache.get(scene.id) === entry) {
          if (previous) draftPreviewCache.set(scene.id, { ...previous, pending: null });
          else draftPreviewCache.delete(scene.id);
        }
        throw error;
      },
    );
  draftPreviewCache.set(scene.id, entry);
  return entry.pending;
}

/** 다 그렸거나 지운 그림의 미리보기는 놓아준다 */
function forgetDraftPreviews(keep: Map<string, number>) {
  for (const [id, entry] of draftPreviewCache) {
    if (keep.has(`story:${id}`)) continue;
    if (entry.url) URL.revokeObjectURL(entry.url);
    draftPreviewCache.delete(id);
  }
}

function loadArtworkPreview(scene: Scene, imageKey: string, guideOpacity: number) {
  const sig = `${imageKey}|${guideOpacity}`;
  const previous = artworkPreviewCache.get(scene.id);
  if (previous?.sig === sig) return previous.url;
  previous?.url.then((url) => url && URL.revokeObjectURL(url));
  const url = renderArtworkPreview(scene, artworkUrl(imageKey), guideOpacity).catch(() => {
    // 실패하면 다음에 다시 시도한다
    if (artworkPreviewCache.get(scene.id)?.sig === sig) artworkPreviewCache.delete(scene.id);
    return null;
  });
  artworkPreviewCache.set(scene.id, { sig, url });
  return url;
}

/**
 * scenes: 카드로 보여 줄 장면들. artworks: 그림 ID → 내 미리보기 그림 (경로와 마지막 완료 시각).
 * 돌려주는 값:
 *   drafts: 그리던 그림이 있는 키 (draftKeyOf) → 저장 시각. 카드의 "이어 그리기" 표시에 쓴다
 *   preview(scene): 이 장면 카드에 보여 줄 내 그림 미리보기 { url, kind } (없으면 null)
 */
export function useMyDrawingPreviews(scenes: Scene[], artworks: Map<number, MyArtworkRef>) {
  // 그리던 그림이 DB에 있는 장면들 (한 번에 불러온다. 못 불러오면 표시만 안 할 뿐 그리기에는 지장 없다)
  const [drafts, setDrafts] = useState<Map<string, number>>(lastDrafts);
  useEffect(() => {
    draftKeys().then((next) => {
      lastDrafts = next;
      forgetDraftPreviews(next);
      setDrafts(next);
    }, () => {});
  }, []);

  const [showGuide] = useSavedSetting("guideVisible");
  const [guideOpacityPct] = useSavedSetting("guideOpacity");
  const guideOpacity = showGuide ? guideOpacityPct / 100 : 0;

  // 그리던 그림 미리보기는 지금 보이는 장면과 상관없이 모두 미리 만들어 둔다 (챕터를 바꿔도 기다리지 않게)
  const [draftPreviews, setDraftPreviews] = useState<Map<string, string | null>>(
    () => new Map([...draftPreviewCache].map(([id, entry]) => [id, entry.url])),
  );
  useEffect(() => {
    let cancelled = false;
    for (const scene of scenes) {
      const savedAt = drafts.get(draftKeyOf(scene));
      if (savedAt === undefined) continue;
      loadDraftPreview(scene, savedAt, guideOpacity).then(
        (url) => !cancelled && setDraftPreviews((prev) => (prev.get(scene.id) === url ? prev : new Map(prev).set(scene.id, url))),
        () => {},
      );
    }
    return () => {
      cancelled = true;
    };
  }, [scenes, drafts, guideOpacity]);

  /** 이 장면 카드에 무엇을 보여 줄지: 마지막으로 완료한 뒤 더 그렸으면 그리던 그림, 아니면 미리보기 그림 */
  const choose = (scene: Scene): "draft" | "artwork" | null => {
    const savedAt = drafts.get(draftKeyOf(scene));
    const artwork = scene.drawingId === undefined ? undefined : artworks.get(scene.drawingId);
    if (savedAt === undefined) return artwork ? "artwork" : null;
    if (!artwork) return "draft";
    return savedAt > artwork.lastPlayedAt + SAME_TIME_MS ? "draft" : "artwork";
  };

  // 완료한 그림 미리보기 (대표 그림을 보여 줄 장면만)
  const [artworkPreviews, setArtworkPreviews] = useState<Map<string, string | null>>(new Map());
  useEffect(() => {
    let cancelled = false;
    for (const scene of scenes) {
      if (choose(scene) !== "artwork") continue;
      const imageKey = artworks.get(scene.drawingId!)!.imageKey;
      loadArtworkPreview(scene, imageKey, guideOpacity).then(
        (url) => !cancelled && setArtworkPreviews((prev) => (prev.get(scene.id) === url ? prev : new Map(prev).set(scene.id, url))),
      );
    }
    return () => {
      cancelled = true;
    };
    // choose 는 drafts·artworks 로만 정해진다
  }, [scenes, artworks, drafts, guideOpacity]);

  const preview = (scene: Scene): { url: string; kind: "draft" | "artwork" } | null => {
    const kind = choose(scene);
    const url = kind === "draft" ? draftPreviews.get(scene.id) : kind === "artwork" ? artworkPreviews.get(scene.id) : null;
    return kind && url ? { url, kind } : null;
  };

  return { drafts, preview };
}
