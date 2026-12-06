// 그림을 완성했을 때 뜨는 "미리보기를 이 그림으로 바꿀까요?" 창.
// 이미 내 미리보기 그림이 있을 때만 뜬다 (처음 완성이면 묻지 않고 바로 미리보기가 된다, StoryPage).
// 예: 미리보기·완성 별·도감 수집 완료·마이룸 갤러리가 새 그림을 따른다. 아니요: 이전 그림을 그대로 둔다.
// 리더보드와 도감 "최고 n점"은 답과 상관없이 점수가 가장 높은 그림을 보여 준다.
import { artworkUrl } from "../../lib/api";

type Props = {
  /** 지금 미리보기 그림 (DB user_artworks.image_key) */
  currentImageKey: string;
  /** 방금 완성한 그림 (PNG data URL, 밑그림 없이) */
  newImage: string;
  /** 밑그림 (두 그림을 같은 밑그림 위에 겹쳐 보여 준다) */
  guideUrl: string | null;
  onChoose: (setPreview: boolean) => void;
};

function Thumb({ src, guideUrl, label, highlight }: { src: string; guideUrl: string | null; label: string; highlight?: boolean }) {
  return (
    <figure className="min-w-0 flex-1">
      <div className={`relative overflow-hidden rounded-2xl border-2 bg-white ${highlight ? "border-sky-deep" : "border-slate-200"}`}>
        {guideUrl && <img src={guideUrl} alt="" className="absolute inset-0 h-full w-full object-contain opacity-35" />}
        <img src={src} alt={label} className="relative block w-full object-contain" />
      </div>
      <figcaption className="mt-1.5 text-xs font-extrabold text-ink-muted">{label}</figcaption>
    </figure>
  );
}

export function PreviewChoiceDialog({ currentImageKey, newImage, guideUrl, onChoose }: Props) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="preview-choice-title" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-4xl bg-white p-7 text-center shadow-card-hover">
        <p className="text-base font-extrabold text-emerald-600">완성했어요! 🎉</p>
        <h2 id="preview-choice-title" className="mt-1 text-xl font-black tracking-[-0.03em]">미리보기를 이 그림으로 바꿀까요?</h2>
        <div className="mt-5 flex items-start gap-3">
          <Thumb src={artworkUrl(currentImageKey)} guideUrl={guideUrl} label="지금 미리보기" />
          <span aria-hidden="true" className="self-center text-2xl font-black text-ink-muted">→</span>
          <Thumb src={newImage} guideUrl={guideUrl} label="새로 완성한 그림" highlight />
        </div>
        <p className="mt-4 text-xs font-medium text-ink-muted">예를 누르면 마이룸에도 새 그림이 걸려요. 리더보드에는 점수가 가장 높은 그림이 보여요.</p>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={() => onChoose(false)}
            className="flex-1 rounded-full bg-slate-100 py-3 text-sm font-black text-ink transition hover:bg-slate-200"
          >
            아니요
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => onChoose(true)}
            className="flex-1 rounded-full bg-sky-deep py-3 text-sm font-black text-white transition hover:brightness-110"
          >
            예, 바꿀게요
          </button>
        </div>
      </div>
    </div>
  );
}
