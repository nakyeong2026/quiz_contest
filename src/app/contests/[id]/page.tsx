import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ApproveButton,
  ContestEditForm,
  DeleteQuestionButton,
  QuestionForm,
  SourceForm,
  StartAttemptButton,
  UnapproveButton,
} from "@/components/ContestForms";
import { ResultBox, ResultProvider } from "@/components/Result";
import { getViewer } from "@/lib/viewer";
import type { createClient } from "@/lib/supabase/server";
import { STATUS_LABEL, contestStatus, formatKst, toKstInputValue } from "@/lib/time";
import { isUuid } from "@/lib/ids";

export const dynamic = "force-dynamic";
// AI 초안은 모델을 차례로 불러 50초까지 걸릴 수 있다(설계 7장)
export const maxDuration = 60;

type Db = Awaited<ReturnType<typeof createClient>>;

type Question = {
  id: string;
  body: string;
  choices: string[];
  correct_choice: number;
  approved: boolean;
  criterion: string;
  evidence: string;
  evidence_source: string;
  origin: string;
};

// 대회 화면(공고 2.6.1항: 대회 링크로 여는 화면).
// - 그 대회 출제자: 자료 칸, AI 초안, 문항 넣기 칸, 초안 카드(승인), 승인한 문항(승인 취소), 응시 목록 링크
// - 다른 로그인 사용자: 응시 시작(start-attempt) 또는 이어 풀기, 내 답안 링크
// - 모두: 시작·종료 시각, 순위표 링크
// result 표지는 화면에 1개만 둔다(ResultBox).
export default async function ContestPage(props: PageProps<"/contests/[id]">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  if (!isUuid(id)) notFound();

  const { supabase, user, profile } = await getViewer();
  if (user && !profile) redirect("/onboarding");

  const { data: contest } = await supabase
    .from("qz_contests")
    .select("id, title, starts_at, ends_at, setter_id")
    .eq("id", id)
    .maybeSingle();
  if (!contest) notFound();

  const now = new Date();
  const status = contestStatus(contest.starts_at, contest.ends_at, now);
  const isOwner = !!user && user.id === contest.setter_id;

  return (
    <ResultProvider>
      <h1>{contest.title}</h1>
      <p>
        <span className={`badge badge-${status}`}>{STATUS_LABEL[status]}</span>
      </p>
      <dl className="facts">
        <dt>시작 시각</dt>
        <dd>{formatKst(contest.starts_at)} (한국 시각)</dd>
        <dt>종료 시각</dt>
        <dd>{formatKst(contest.ends_at)} (한국 시각)</dd>
        <dt>제한 시간</dt>
        <dd>응시를 시작한 때부터 5분</dd>
        <dt>정답 공개</dt>
        <dd>종료 시각 5분 뒤</dd>
      </dl>
      <p className="links">
        <Link href={`/contests/${id}/leaderboard`} data-testid="leaderboard-link">
          순위표
        </Link>
        {isOwner && <Link href={`/contests/${id}/attempts`}>응시 목록</Link>}
      </p>

      {isOwner ? (
        <SetterArea
          supabase={supabase}
          contestId={id}
          title={contest.title}
          startsAt={contest.starts_at}
          endsAt={contest.ends_at}
          editId={typeof sp.edit === "string" ? sp.edit : null}
          started={status !== "before"}
        />
      ) : user ? (
        <PlayerArea supabase={supabase} contestId={id} userId={user.id} />
      ) : (
        <p className="muted">
          응시하려면 <Link href="/login">로그인</Link>하세요. 순위표는 로그인하지 않아도 볼 수 있습니다.
        </p>
      )}

      <ResultBox />
    </ResultProvider>
  );
}

// 응시하는 사람의 부분: 아직 응시하지 않았으면 start-attempt, 시작했으면 이어 풀기(표지 없음)
async function PlayerArea({ supabase, contestId, userId }: { supabase: Db; contestId: string; userId: string }) {
  const { data: attempt } = await supabase
    .from("qz_attempts")
    .select("id, submitted_at, is_late")
    .eq("contest_id", contestId)
    .eq("player_id", userId)
    .maybeSingle();

  return (
    <section>
      <h2>응시</h2>
      {!attempt ? (
        <>
          <p className="muted small">
            진행 중인 대회에 한 번만 응시할 수 있습니다. 시작하면 5분 안에 답안을 내야 하고, 다시 시작할 수 없습니다.
          </p>
          <StartAttemptButton contestId={contestId} />
        </>
      ) : attempt.submitted_at ? (
        <p>
          답안을 냈습니다{attempt.is_late ? "(지각 제출)" : ""}.{" "}
          <Link href={`/contests/${contestId}/my`} data-testid="my-answers-link">
            내 답안 보기
          </Link>
        </p>
      ) : (
        <p className="links">
          <Link href={`/contests/${contestId}/attempt`} className="button-link">
            이어 풀기
          </Link>
          <Link href={`/contests/${contestId}/my`} data-testid="my-answers-link">
            내 답안 보기
          </Link>
        </p>
      )}
    </section>
  );
}

// 그 대회 출제자의 부분
async function SetterArea({
  supabase,
  contestId,
  title,
  startsAt,
  endsAt,
  editId,
  started,
}: {
  supabase: Db;
  contestId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  editId: string | null;
  started: boolean;
}) {
  const [{ data: source }, { data: rows }] = await Promise.all([
    supabase.from("qz_contest_sources").select("source_text").eq("contest_id", contestId).maybeSingle(),
    supabase
      .from("qz_questions")
      .select("id, body, choices, correct_choice, approved, criterion, evidence, evidence_source, origin")
      .eq("contest_id", contestId)
      .order("created_at", { ascending: true }),
  ]);
  const questions = (rows ?? []) as Question[];
  const drafts = questions.filter((q) => !q.approved);
  const approved = questions.filter((q) => q.approved);
  const editing = editId ? (questions.find((q) => q.id === editId) ?? null) : null;

  return (
    <>
      {started && (
        <p className="notice-strong">
          대회가 시작되어 문항, 정답, 시작·종료 시각을 바꿀 수 없습니다. 바꾸는 단추를 누르면 「막힘」으로 거절됩니다.
        </p>
      )}

      <section>
        <h2>1. 대회 자료</h2>
        <p className="muted small">
          문항의 근거 문장은 이 자료에 그대로 들어 있어야 승인할 수 있습니다. 「AI로 문항 초안 만들기」는 이 칸에 지금 들어
          있는 글로 초안을 만들고, 그 글을 자료로 함께 저장합니다.
        </p>
        <SourceForm contestId={contestId} initialText={source?.source_text ?? ""} />
      </section>

      <section>
        <h2>2. {editing ? "문항 고치기" : "문항 넣기"}</h2>
        <QuestionForm key={editing?.id ?? "new"} contestId={contestId} editingId={editing?.id ?? null}>
          <QuestionFields q={editing} />
        </QuestionForm>
      </section>

      <section>
        <h2>3. 초안 {drafts.length}개</h2>
        <p className="muted small">
          승인 조건: 최상급 표현(가장, 최초, 최고, 제일, 최대, 최소)이 있으면 판단 기준을 채움 · 근거 문장이 대회 자료에 그대로
          있음 · 근거의 출처를 채움 · 선택지 4개가 서로 다름
        </p>
        {drafts.length === 0 && <p className="muted">초안이 없습니다.</p>}
        {drafts.map((q) => (
          <article key={q.id} className="card draft-card">
            <QuestionDetails q={q} />
            <div className="buttons">
              <ApproveButton questionId={q.id} />
              <Link href={`/contests/${contestId}?edit=${q.id}`} scroll={false}>
                고치기
              </Link>
              <DeleteQuestionButton questionId={q.id} />
            </div>
          </article>
        ))}
      </section>

      <section>
        <h2>4. 승인한 문항 {approved.length}개</h2>
        <p className="muted small">응시는 승인한 문항이 5~20개일 때만 시작할 수 있습니다. 응시 화면에는 승인한 문항만 나옵니다.</p>
        {approved.length === 0 && <p className="muted">승인한 문항이 없습니다.</p>}
        {approved.map((q) => (
          <article key={q.id} className="card approved-card">
            <QuestionDetails q={q} />
            <div className="buttons">
              <UnapproveButton questionId={q.id} />
              <Link href={`/contests/${contestId}?edit=${q.id}`} scroll={false}>
                고치기
              </Link>
              <DeleteQuestionButton questionId={q.id} />
            </div>
          </article>
        ))}
      </section>

      <section>
        <h2>5. 대회 정보 고치기</h2>
        <details>
          <summary>대회 이름과 시각 고치기(시작 전에만)</summary>
          <ContestEditForm contestId={contestId}>
            <label>
              대회 이름
              <input name="title" defaultValue={title} maxLength={100} required />
            </label>
            <label>
              시작 시각(한국 시각)
              <input type="datetime-local" name="starts_at" defaultValue={toKstInputValue(startsAt)} required />
            </label>
            <label>
              종료 시각(한국 시각)
              <input type="datetime-local" name="ends_at" defaultValue={toKstInputValue(endsAt)} required />
            </label>
          </ContestEditForm>
        </details>
      </section>
    </>
  );
}

// 문항 넣기 칸(공고 2.6.4항, 2.6.5항). 고칠 때는 그 문항 값을 미리 채운다
function QuestionFields({ q }: { q: Question | null }) {
  return (
    <>
      <label>
        본문
        <textarea name="body" data-testid="question-body" defaultValue={q?.body ?? ""} rows={3} maxLength={1000} required />
      </label>
      {[1, 2, 3, 4].map((n) => (
        <label key={n}>
          선택지 {n}
          <input
            name={`choice_${n}`}
            data-testid={`question-choice-${n}`}
            defaultValue={q?.choices[n - 1] ?? ""}
            maxLength={200}
            required
          />
        </label>
      ))}
      <label>
        정답(선택지 번호 1~4)
        <input
          type="number"
          name="correct"
          data-testid="question-correct"
          min={1}
          max={4}
          step={1}
          defaultValue={q?.correct_choice ?? ""}
          required
        />
      </label>
      <label>
        판단 기준(본문이나 선택지에 「가장」 같은 최상급 표현이 있으면 꼭 채움)
        <textarea name="criterion" data-testid="question-criterion" defaultValue={q?.criterion ?? ""} rows={2} maxLength={500} />
      </label>
      <label>
        근거 문장(대회 자료에서 그대로 복사)
        <textarea name="evidence" data-testid="question-evidence" defaultValue={q?.evidence ?? ""} rows={2} maxLength={1000} />
      </label>
      <label>
        근거의 출처(책, 누리집 주소, 문서 이름 등)
        <input
          name="evidence_source"
          data-testid="question-evidence-source"
          defaultValue={q?.evidence_source ?? ""}
          maxLength={300}
        />
      </label>
    </>
  );
}

// 카드 안의 문항 내용. 본문은 입력 칸이 아닌 글자로 보인다(공고 2.6.10항)
function QuestionDetails({ q }: { q: Question }) {
  return (
    <>
      <p className="q-body">{q.body}</p>
      <ol className="choices">
        {q.choices.map((c, i) => (
          <li key={i}>{c}</li>
        ))}
      </ol>
      <dl className="facts small">
        <dt>정답</dt>
        <dd>{q.correct_choice}번</dd>
        <dt>판단 기준</dt>
        <dd>{q.criterion || "(비어 있음)"}</dd>
        <dt>근거 문장</dt>
        <dd>{q.evidence || "(비어 있음)"}</dd>
        <dt>근거의 출처</dt>
        <dd>{q.evidence_source || "(비어 있음)"}</dd>
        <dt>만든 방법</dt>
        <dd>{q.origin === "ai" ? "AI 초안" : "손으로 넣음"}</dd>
      </dl>
    </>
  );
}
