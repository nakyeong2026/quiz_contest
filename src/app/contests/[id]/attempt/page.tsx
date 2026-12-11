import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AttemptForm, type AttemptQuestion } from "@/components/AttemptForm";
import { getViewer } from "@/lib/viewer";
import { isUuid } from "@/lib/ids";
import { blockedMessage } from "@/lib/messages";

export const dynamic = "force-dynamic";

// 응시 화면. 자기 응시만 연다. 문항과 선택지는 DB 함수(qz_attempt_view)가 정답 없이, 섞인 순서로 준다.
// 새로 고침하거나 다시 들어와도 같은 응시, 같은 순서다(공고 2.2절, PRD F-32).
export default async function AttemptPage(props: PageProps<"/contests/[id]/attempt">) {
  const { id } = await props.params;
  if (!isUuid(id)) notFound();
  const { supabase, user, profile } = await getViewer();
  if (!user) redirect("/login");
  if (!profile) redirect("/onboarding");

  const { data: contest } = await supabase.from("qz_contests").select("id, title").eq("id", id).maybeSingle();
  if (!contest) notFound();

  const { data: attempt } = await supabase
    .from("qz_attempts")
    .select("id")
    .eq("contest_id", id)
    .eq("player_id", user.id)
    .maybeSingle();

  if (!attempt) {
    return (
      <>
        <h1>{contest.title}: 응시</h1>
        <p className="result" data-testid="result">
          막힘: 이 대회에 시작한 응시가 없습니다. 대회 화면에서 「응시 시작」을 눌러 주세요.
        </p>
        <p>
          <Link href={`/contests/${id}`}>대회 화면으로</Link>
        </p>
      </>
    );
  }

  const { data: rows, error } = await supabase.rpc("qz_attempt_view", { p_attempt_id: attempt.id });
  if (error || !rows || rows.length === 0) {
    return (
      <>
        <h1>{contest.title}: 응시</h1>
        <p className="result" data-testid="result">
          {error ? blockedMessage(error) : "막힘: 응시 문항을 불러오지 못했습니다"}
        </p>
      </>
    );
  }

  const first = rows[0];
  const questions: AttemptQuestion[] = rows.map((r) => ({
    id: r.question_id,
    position: r.q_position,
    body: r.body,
    choiceNumbers: r.choice_numbers,
    choiceTexts: r.choice_texts,
  }));

  return (
    <>
      <h1>{contest.title}: 응시</h1>
      <p className="muted small">
        문항 {questions.length}개를 모두 이 화면에서 풉니다. 답을 고른 뒤 맨 아래 「답안 제출」을 누르세요.{" "}
        <Link href={`/contests/${id}`}>대회 화면으로</Link>
      </p>
      <AttemptForm
        attemptId={attempt.id}
        contestId={id}
        questions={questions}
        startedAt={first.started_at}
        serverNow={first.server_now}
        alreadySubmitted={first.submitted_at !== null}
        isLate={first.is_late}
        initialLeaveCount={first.leave_count}
      />
    </>
  );
}
