// 스토리 그리기의 타이머와 기록 저장.
// 첫 획을 그을 때 타이머를 시작하고, 완료하면 점수·색칠 비율·걸린 시간·완성 그림을 기록(play_records, user_artworks)으로 저장한다.
// isBest: 이 기록이 대표 작품(가장 최근에 완성한 그림, 완성한 그림이 없으면 최고 기록)이 됐는지. 장면 미리보기·별이 이 그림을 따른다.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../../lib/api";

export type Submission =
  | { status: "saving"; score: number; fillPct: number | null; durationMs: number }
  | { status: "saved"; score: number; fillPct: number | null; durationMs: number; isBest: boolean; complete: boolean }
  | { status: "error"; score: number; fillPct: number | null; durationMs: number; message: string; expired: boolean };

/** drawingId: DB drawings.drawing_id. 없으면(아직 DB에 없는 장면) 저장하지 않는다 */
export function useRecordSubmission(drawingId: number | undefined, onSaved?: () => void) {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const timerRunning = startedAt !== null && submission === null;
  /** 완료할 때 꺼낸 완성 그림. "다시 저장하기" 때 같은 그림을 다시 보낸다 */
  const artworkRef = useRef<string | null>(null);
  const sent = useRef(false);

  /** 그림판의 획 시작에 연결한다 (처음 한 번만 시각을 잰다) */
  const startTimer = useCallback(() => setStartedAt((t) => t ?? Date.now()), []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => setElapsedMs(Date.now() - startedAt), 250);
    return () => clearInterval(id);
  }, [timerRunning, startedAt]);

  const send = useCallback(
    (score: number, fillPct: number | null, durationMs: number) => {
      if (drawingId === undefined || sent.current) return;
      sent.current = true;
      setSubmission({ status: "saving", score, fillPct, durationMs });
      api.savePlayRecord(drawingId, score, fillPct, durationMs, artworkRef.current).then(
        (r) => {
          onSaved?.();
          setSubmission({ status: "saved", score, fillPct, durationMs, isBest: r.isBest, complete: r.complete });
        },
        (e: unknown) => {
          sent.current = false;
          setSubmission({
            status: "error",
            score,
            fillPct,
            durationMs,
            message: e instanceof ApiError ? e.message : "기록을 저장하지 못했어요.",
            expired: e instanceof ApiError && e.status === 401,
          });
        },
      );
    },
    [drawingId, onSaved],
  );

  /** 완료: 타이머를 멈추고 점수·색칠 비율·걸린 시간·완성 그림(PNG data URL)을 저장한다 */
  const submit = (score: number, fillPct: number | null, artwork: string | null) => {
    if (startedAt === null) return;
    const durationMs = Date.now() - startedAt;
    setElapsedMs(durationMs);
    artworkRef.current = artwork;
    send(score, fillPct, durationMs);
  };

  /** 저장에 실패했을 때 같은 점수·색칠 비율·시간·그림으로 다시 보낸다 */
  const resend = () => submission && send(submission.score, submission.fillPct, submission.durationMs);

  return { startedAt, elapsedMs, timerRunning, startTimer, submission, submit, resend };
}
