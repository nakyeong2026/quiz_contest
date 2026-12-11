"use client";

import { useRef, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useResult } from "@/components/Result";
import {
  approveQuestion,
  deleteQuestion,
  saveQuestion,
  saveSource,
  startAttempt,
  unapproveQuestion,
  updateContest,
  type ActionResult,
} from "@/app/actions/contest";
import { generateAiDraft } from "@/app/actions/ai";

// 대회 화면의 단추와 양식들. 결과는 모두 화면에 하나뿐인 result 상자(Result.tsx)에 쓴다.
// 양식은 onSubmit으로 직접 보내서, 저장 뒤에 입력한 글이 예전 값으로 되돌아가지 않게 한다.

export function useRunner() {
  const { setMessage } = useResult();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  function run(task: () => Promise<ActionResult>, after?: (r: ActionResult) => void) {
    setMessage("");
    startTransition(async () => {
      try {
        const r = await task();
        setMessage(r.message);
        after?.(r);
        if (r.go) router.push(r.go);
      } catch {
        setMessage("막힘: 요청을 처리하지 못했습니다. 잠시 뒤 다시 눌러 주세요");
      }
    });
  }
  return { run, pending };
}

function formDataOf(e: FormEvent<HTMLFormElement>): { fd: FormData; submitter: HTMLElement | null } {
  e.preventDefault();
  const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
  return { fd: new FormData(e.currentTarget), submitter };
}

// 자료 칸 + 자료 저장 + AI 초안(공고 2.6.4항). AI 초안은 칸에 지금 들어 있는 글로 만든다
export function SourceForm({ contestId, initialText }: { contestId: string; initialText: string }) {
  const { run, pending } = useRunner();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    const { fd, submitter } = formDataOf(e);
    if (submitter?.dataset.kind === "ai") {
      run(() => generateAiDraft(contestId, fd));
    } else {
      run(() => saveSource(contestId, fd));
    }
  }
  return (
    <form onSubmit={onSubmit} className="stack">
      <label>
        대회 자료(문항의 근거가 되는 글을 붙여 넣으세요)
        <textarea
          name="source_text"
          data-testid="source-text"
          defaultValue={initialText}
          rows={8}
          maxLength={20000}
        />
      </label>
      <div className="buttons">
        <button type="submit" data-kind="save" data-testid="source-save" disabled={pending}>
          자료 저장
        </button>
        <button type="submit" data-kind="ai" data-testid="ai-draft" disabled={pending}>
          AI로 문항 초안 만들기
        </button>
        {pending && <span className="muted small">처리 중… (AI 초안은 1분까지 걸릴 수 있습니다)</span>}
      </div>
    </form>
  );
}

// 문항 넣기 양식의 껍데기. 칸(children)은 서버에서 그려 넘긴다(정답 값을 브라우저 부품 props에 두지 않음)
export function QuestionForm({
  contestId,
  editingId,
  children,
}: {
  contestId: string;
  editingId: string | null;
  children: ReactNode;
}) {
  const { run, pending } = useRunner();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    const { fd } = formDataOf(e);
    run(
      () => saveQuestion(contestId, fd),
      (r) => {
        if (r.message.startsWith("막힘")) return;
        if (editingId) router.replace(`/contests/${contestId}`, { scroll: false });
        else formRef.current?.reset();
      },
    );
  }
  return (
    <form ref={formRef} onSubmit={onSubmit} className="stack">
      {editingId && <input type="hidden" name="question_id" value={editingId} />}
      {children}
      <div className="buttons">
        <button type="submit" className="primary" data-testid="question-save" disabled={pending}>
          {editingId ? "고친 문항 저장(다시 초안이 됨)" : "문항 저장(초안)"}
        </button>
        {editingId && (
          <button type="button" onClick={() => router.replace(`/contests/${contestId}`, { scroll: false })}>
            고치기 그만두기
          </button>
        )}
      </div>
    </form>
  );
}

// 대회 이름·시각 고치기(표지 없음. 시작 뒤에는 DB가 막음)
export function ContestEditForm({ contestId, children }: { contestId: string; children: ReactNode }) {
  const { run, pending } = useRunner();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    const { fd } = formDataOf(e);
    run(() => updateContest(contestId, fd));
  }
  return (
    <form onSubmit={onSubmit} className="stack">
      {children}
      <div className="buttons">
        <button type="submit" disabled={pending}>
          대회 정보 고치기
        </button>
      </div>
    </form>
  );
}

// 초안 카드의 승인 단추(초안마다 1개, 공고 2.6.5항)
export function ApproveButton({ questionId }: { questionId: string }) {
  const { run, pending } = useRunner();
  return (
    <button
      type="button"
      className="primary"
      data-testid="question-approve"
      disabled={pending}
      onClick={() => run(() => approveQuestion(questionId))}
    >
      승인
    </button>
  );
}

// 승인한 문항의 승인 취소 단추(공고: 다른 표지를 붙임)
export function UnapproveButton({ questionId }: { questionId: string }) {
  const { run, pending } = useRunner();
  return (
    <button
      type="button"
      data-testid="question-unapprove"
      disabled={pending}
      onClick={() => run(() => unapproveQuestion(questionId))}
    >
      승인 취소
    </button>
  );
}

export function DeleteQuestionButton({ questionId }: { questionId: string }) {
  const { run, pending } = useRunner();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (window.confirm("이 문항을 지울까요? 되돌릴 수 없습니다.")) run(() => deleteQuestion(questionId));
      }}
    >
      지우기
    </button>
  );
}

// 새 응시 시작 단추(공고 2.6.6항). 이어 풀기에는 이 단추를 쓰지 않는다
export function StartAttemptButton({ contestId }: { contestId: string }) {
  const { run, pending } = useRunner();
  return (
    <button
      type="button"
      className="primary"
      data-testid="start-attempt"
      disabled={pending}
      onClick={() => run(() => startAttempt(contestId))}
    >
      {pending ? "시작하는 중…" : "응시 시작"}
    </button>
  );
}
