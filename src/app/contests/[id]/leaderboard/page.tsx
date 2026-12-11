import Link from "next/link";
import { notFound } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { isUuid } from "@/lib/ids";

export const dynamic = "force-dynamic";

// 순위표(공고 2.6.8항). 로그인하지 않은 사람도 본다. 제한 시간 안에 낸 응시만,
// 점수 높은 순 → 풀이 시간(초) 짧은 순, 둘 다 같으면 같은 순위(1, 1, 3). 계산은 DB 함수가 한다.
// rank, score, elapsed 칸에는 숫자만 쓴다. 이메일은 보이지 않는다.
export default async function LeaderboardPage(props: PageProps<"/contests/[id]/leaderboard">) {
  const { id } = await props.params;
  if (!isUuid(id)) notFound();
  const { supabase } = await getViewer();

  const { data: contest } = await supabase.from("qz_contests").select("id, title").eq("id", id).maybeSingle();
  if (!contest) notFound();
  const { data: rows, error } = await supabase.rpc("qz_leaderboard", { p_contest_id: id });

  return (
    <>
      <h1>{contest.title}: 순위표</h1>
      <p className="muted small">
        제한 시간(5분) 안에 낸 답안만 오릅니다. 점수가 같으면 풀이 시간(초)이 짧은 사람이 앞이고, 둘 다 같으면 같은
        순위입니다.
      </p>
      {error && <p className="notice">순위표를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>}
      <table className="leaderboard">
        <thead>
          <tr>
            <th>순위</th>
            <th>이름</th>
            <th>점수(맞힌 문항 수)</th>
            <th>풀이 시간(초)</th>
          </tr>
        </thead>
        <tbody>
          {(rows ?? []).map((r, i) => (
            <tr key={i} data-testid="leaderboard-row">
              <td data-testid="rank">{r.rank}</td>
              <td data-testid="name">{r.display_name}</td>
              <td data-testid="score">{r.score}</td>
              <td data-testid="elapsed">{r.elapsed}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows && rows.length === 0 && <p className="muted">아직 순위표에 오른 사람이 없습니다.</p>}
      <p>
        <Link href={`/contests/${id}`}>대회 화면으로</Link>
      </p>
    </>
  );
}
