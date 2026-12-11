import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { isUuid } from "@/lib/ids";
import { blockedMessage } from "@/lib/messages";
import { formatKst } from "@/lib/time";

export const dynamic = "force-dynamic";

// 내 답안(공고 2.6.7항). DB 함수(qz_my_result)가 자기 응시만, 정답은 공개 시각(종료 + 5분) 뒤에만 준다.
// 공개 전에는 my-answer-row 안에 정답이나 맞고 틀림에 관한 글을 두지 않는다.
export default async function MyAnswersPage(props: PageProps<"/contests/[id]/my">) {
  const { id } = await props.params;
  if (!isUuid(id)) notFound();
  const { supabase, user, profile } = await getViewer();
  if (!user) redirect("/login");
  if (!profile) redirect("/onboarding");

  const { data: contest } = await supabase.from("qz_contests").select("id, title").eq("id", id).maybeSingle();
  if (!contest) notFound();

  const { data: rows, error } = await supabase.rpc("qz_my_result", { p_contest_id: id });
  const back = (
    <p className="links">
      <Link href={`/contests/${id}`}>대회 화면으로</Link>
      <Link href={`/contests/${id}/leaderboard`}>순위표</Link>
    </p>
  );
  if (error || !rows || rows.length === 0) {
    return (
      <>
        <h1>{contest.title}: 내 답안</h1>
        <p className="result" data-testid="result">
          {error ? blockedMessage(error) : "막힘: 이 대회에 응시한 기록이 없습니다"}
        </p>
        {back}
      </>
    );
  }

  const head = rows[0];
  return (
    <>
      <h1>{contest.title}: 내 답안</h1>
      <section data-testid="my-answers" className="my-answers">
        {head.submitted ? (
          <p className="score-line">
            내 점수 <strong data-testid="my-score">{head.score ?? 0}</strong>점 / {rows.length}문항
            {head.is_late ? " (지각 제출이라 0점)" : ""}
            {head.elapsed !== null ? ` · 풀이 시간 ${head.elapsed}초` : ""}
          </p>
        ) : (
          <p className="score-line">
            아직 답안을 내지 않았습니다. <Link href={`/contests/${id}/attempt`}>응시 화면으로</Link>
          </p>
        )}
        <p className="muted small">
          {head.revealed
            ? "정답 공개 시각이 지나 정답을 함께 보입니다."
            : head.submitted
              ? `정답은 ${formatKst(head.reveal_at)}(한국 시각, 종료 5분 뒤)부터 보입니다.`
              : "정답은 답안을 내고 공개 시각이 지나야 보입니다."}
        </p>
        <ol className="plain">
          {rows.map((r, i) => (
            <li key={r.question_id} className="card" data-testid="my-answer-row">
              <p className="q-body">
                {i + 1}. {r.body}
              </p>
              <div>
                내가 고른 답:{" "}
                {r.my_choice ? (
                  <>
                    <span data-testid="my-choice">{r.choices[r.my_choice - 1]}</span>
                    <span className="muted small"> (선택지 {r.my_choice}번)</span>
                  </>
                ) : (
                  <span data-testid="my-choice">고르지 않음</span>
                )}
              </div>
              {head.revealed && r.correct_choice !== null && (
                <div>
                  정답:{" "}
                  <span data-testid="correct-choice">{r.choices[r.correct_choice - 1]}</span>
                  <span className="muted small"> (선택지 {r.correct_choice}번)</span>
                  {" · "}
                  {r.my_choice === r.correct_choice ? "맞음" : "틀림"}
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
      {back}
    </>
  );
}
