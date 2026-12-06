// 스토리 장면 카드 오른쪽 위의 완성 별: 완성한 그림은 노란색으로 채운 별, 아직이면 빈 별.
// (도감 생물 카드는 "수집 완료" 도장으로 이미 보여 주므로 별을 넣지 않는다)
// 완성 = 일치율 80% 이상 또는 색칠 90% 이상으로 완성 그림이 저장된 그림 (DB v_completed_drawings).
// 카드의 미리보기 칸(position: relative) 안에 넣는다.
export default function CompletionStar({ complete }: { complete: boolean }) {
  return (
    <span
      role="img"
      aria-label={complete ? "완성한 그림" : "아직 완성하지 않은 그림"}
      title={complete ? "완성했어요!" : "일치율 80% 이상이나 색칠 90% 이상으로 완료하면 별이 채워져요"}
      className="absolute right-2.5 top-2.5 flex size-9 items-center justify-center rounded-full bg-white/90 shadow-sm"
    >
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
        <path
          d="M12 2.8l2.75 5.6 6.15.9-4.45 4.33 1.05 6.12L12 16.87l-5.5 2.88 1.05-6.12L3.1 9.3l6.15-.9z"
          fill={complete ? "#facc15" : "none"}
          stroke={complete ? "#d97706" : "#94a3b8"}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
