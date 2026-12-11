import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { isUuid } from "@/lib/ids";
import { blockedMessage } from "@/lib/messages";
import { formatKst } from "@/lib/time";

export const dynamic = "force-dynamic";

// 응시 목록(공고 2.6.1항, 2.6.6항 leave-count). 그 대회 출제자만 본다(DB 함수가 검사).
export default async function AttemptsPage(props: PageProps<"/contests/[id]/attempts">) {
  const { id } = await props.params;
  if (!isUuid(id)) notFound();
  const { supabase, user, profile } = await getViewer();
  if (!user) redirect("/login");
  if (!profile) redirect("/onboarding");

  const { data: contest } = await supabase.from("qz_contests").select("id, title").eq("id", id).maybeSingle();
  if (!contest) notFound();
  const { data: rows, error } = await supabase.rpc("qz_contest_attempts", { p_contest_id: id });

  return (
    <>
      <h1>{contest.title}: 응시 목록</h1>
      {error ? (
        <p className="result" data-testid="result">
          {blockedMessage(error)}
        </p>
      ) : (
        <>
          <p className="muted small">화면을 벗어난 횟수는 응시 중 다른 탭이나 창으로 옮긴 횟수입니다. 점수에는 영향이 없습니다.</p>
          <table>
            <thead>
              <tr>
                <th>이름</th>
                <th>시작(한국 시각)</th>
                <th>제출</th>
                <th>점수</th>
                <th>풀이 시간(초)</th>
                <th>화면을 벗어난 횟수</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((r) => (
                <tr key={r.attempt_id}>
                  <td>{r.display_name}</td>
                  <td>{formatKst(r.started_at)}</td>
                  <td>{r.submitted_at ? (r.is_late ? "지각 제출" : "제출") : "아직 안 냄"}</td>
                  <td>{r.score ?? "-"}</td>
                  <td>{r.elapsed ?? "-"}</td>
                  <td data-testid="leave-count">{r.leave_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows && rows.length === 0 && <p className="muted">아직 응시한 사람이 없습니다.</p>}
        </>
      )}
      <p>
        <Link href={`/contests/${id}`}>대회 화면으로</Link>
      </p>
    </>
  );
}
