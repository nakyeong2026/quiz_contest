"use client";

import type { FormEvent } from "react";
import { useRunner } from "@/components/ContestForms";
import { useResult } from "@/components/Result";
import { createContest } from "@/app/actions/contest";

// 대회 열기 양식(공고 2.6.3항). 시각 칸은 datetime-local이고 서버가 한국 시각으로 읽는다(공고 2.6.10항)
// 막혔을 때 넣은 값이 지워지지 않도록 onSubmit으로 보낸다.
export function NewContestForm() {
  const { run, pending } = useRunner();
  const { message } = useResult();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    run(() => createContest(fd));
  }
  return (
    <form onSubmit={onSubmit} className="stack">
      <label>
        대회 이름
        <input name="title" data-testid="contest-title" maxLength={100} required />
      </label>
      <label>
        시작 시각(한국 시각)
        <input type="datetime-local" name="starts_at" data-testid="contest-starts" required />
      </label>
      <label>
        종료 시각(한국 시각)
        <input type="datetime-local" name="ends_at" data-testid="contest-ends" required />
      </label>
      <p className="muted small">시작 시각은 지금 이후, 대회 길이는 6분 이상 24시간 이하로 정합니다.</p>
      <button type="submit" className="primary" data-testid="contest-save" disabled={pending}>
        {pending ? "저장 중…" : "대회 저장"}
      </button>
      <p className="result" data-testid="result" aria-live="polite">
        {message}
      </p>
    </form>
  );
}
