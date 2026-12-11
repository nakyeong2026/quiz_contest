"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { recordLeave, submitAnswers } from "@/app/actions/attempt";

export type AttemptQuestion = {
  id: string;
  position: number;
  body: string;
  choiceNumbers: number[]; // 섞인 순서의 「섞기 전 번호」(1~4)
  choiceTexts: string[];
};

type Props = {
  attemptId: string;
  contestId: string;
  questions: AttemptQuestion[];
  startedAt: string;
  serverNow: string;
  alreadySubmitted: boolean;
  isLate: boolean;
  initialLeaveCount: number;
};

const LIMIT_MS = 300 * 1000;

// 고른 답 보관함: sessionStorage(새로 고침해도 남음). 쓸 수 없으면 메모리에 둔다
const memory = new Map<string, string>();
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
function readStored(key: string): string {
  try {
    return sessionStorage.getItem(key) ?? memory.get(key) ?? "{}";
  } catch {
    return memory.get(key) ?? "{}";
  }
}
function writeStored(key: string, value: string) {
  memory.set(key, value);
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // 저장 공간을 못 쓰면 메모리 값만 쓴다
  }
  listeners.forEach((l) => l());
}
function parseAnswers(raw: string): Record<string, number> {
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}

// 응시 화면(공고 2.6.6항). 문항 전체를 한 화면에 보이고, 문항마다 attempt-question 안에 answer-choice 4개.
// - 고른 답은 sessionStorage에 두어 새로 고침해도 남는다(설계 5장)
// - 남은 시간은 서버 시각 기준(서버가 준 지금 시각과 브라우저 시계의 차이를 보정)
// - 시간이 지나도 문항과 제출 단추를 그대로 둔다. 늦게 내면 DB가 지각으로 기록한다(공고 2.6.10항 보완)
// - 화면을 벗어나면(다른 탭·창) 한 번에 1씩 서버에 기록한다. 막지는 않는다(공고 2.2절 8번)
export function AttemptForm(props: Props) {
  const { attemptId, contestId, questions } = props;
  const storageKey = `qz-answers-${attemptId}`;
  const raw = useSyncExternalStore(
    subscribe,
    () => readStored(storageKey),
    () => "{}",
  );
  const answers = useMemo(() => parseAnswers(raw), [raw]);
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(props.alreadySubmitted);
  const [leaveCount, setLeaveCount] = useState(props.initialLeaveCount);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const offsetRef = useRef(0);
  const submittedRef = useRef(props.alreadySubmitted);

  // 서버 시각 보정과 1초마다 남은 시간 다시 그리기
  useEffect(() => {
    offsetRef.current = new Date(props.serverNow).getTime() - Date.now();
    const tick = () => setNowMs(Date.now() + offsetRef.current);
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [props.serverNow]);

  // 화면 이탈 감지: 「화면 안 → 밖」으로 바뀔 때 한 번만 기록
  // 새로 고침이나 다른 주소로 이동하며 페이지를 떠날 때도 브라우저가 hidden 신호를 보내므로,
  // beforeunload/pagehide가 오면 그 뒤 신호는 세지 않는다(다른 탭·창으로 옮긴 것이 아님).
  useEffect(() => {
    let inside = document.visibilityState === "visible";
    let unloading = false;
    const markUnloading = () => {
      unloading = true;
    };
    const leave = () => {
      if (unloading || !inside || submittedRef.current) return;
      inside = false;
      recordLeave(attemptId).then((n) => {
        if (typeof n === "number") setLeaveCount(n);
      });
    };
    const back = () => {
      if (document.visibilityState === "visible") inside = true;
    };
    const onVisibility = () => (document.visibilityState === "hidden" ? leave() : back());
    window.addEventListener("beforeunload", markUnloading);
    window.addEventListener("pagehide", markUnloading);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", markUnloading);
      window.removeEventListener("pagehide", markUnloading);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [attemptId]);

  function choose(questionId: string, original: number) {
    writeStored(storageKey, JSON.stringify({ ...parseAnswers(readStored(storageKey)), [questionId]: original }));
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    startTransition(async () => {
      try {
        const r = await submitAnswers(attemptId, answers);
        setMessage(r.message);
        if (r.submitted) {
          submittedRef.current = true;
          setSubmitted(true);
        }
      } catch {
        setMessage("막힘: 제출 요청을 보내지 못했습니다. 다시 눌러 주세요");
      }
    });
  }

  const remainingMs = nowMs === null ? null : new Date(props.startedAt).getTime() + LIMIT_MS - nowMs;
  const unanswered = questions.filter((q) => !answers[q.id]).length;

  return (
    <form onSubmit={onSubmit} className="attempt">
      <div className="attempt-status">
        {submitted ? (
          <span>답안을 냈습니다{props.alreadySubmitted && props.isLate ? "(지각 제출)" : ""}. 제출한 답안은 고칠 수 없습니다.</span>
        ) : remainingMs === null ? (
          <span>남은 시간 계산 중…</span>
        ) : remainingMs > 0 ? (
          <span>
            남은 시간 <strong>{formatRemaining(remainingMs)}</strong>
          </span>
        ) : (
          <span className="late">제한 시간(5분)이 지났습니다. 지금 내면 지각 제출(0점)로 기록됩니다.</span>
        )}
        <span className="muted small">화면을 벗어난 횟수 {leaveCount}회(출제자에게 보입니다)</span>
      </div>

      {questions.map((q, i) => (
        <fieldset key={q.id} className="card" data-testid="attempt-question">
          <legend>문항 {i + 1}</legend>
          <p className="q-body">{q.body}</p>
          {q.choiceNumbers.map((original, k) => (
            <label key={original} className="row choice" data-testid="answer-choice">
              <input
                type="radio"
                name={`q-${q.id}`}
                value={original}
                checked={answers[q.id] === original}
                onChange={() => choose(q.id, original)}
              />
              <span>{q.choiceTexts[k]}</span>
            </label>
          ))}
        </fieldset>
      ))}

      <p className="muted small">
        {unanswered > 0 ? `아직 고르지 않은 문항이 ${unanswered}개 있습니다. ` : ""}제출은 한 번만 할 수 있습니다.
      </p>
      <button type="submit" className="primary" data-testid="submit-answers" disabled={pending}>
        {pending ? "제출 중…" : "답안 제출"}
      </button>
      <p className="result" data-testid="result" aria-live="polite">
        {message}
      </p>
      {submitted && (
        <p>
          <Link href={`/contests/${contestId}/my`}>내 답안과 점수 보기</Link>
        </p>
      )}
    </form>
  );
}

function formatRemaining(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}분 ${String(s).padStart(2, "0")}초`;
}
