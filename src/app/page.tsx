import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { getViewer } from "@/lib/viewer";
import { STATUS_LABEL, contestStatus, formatKst } from "@/lib/time";

export const dynamic = "force-dynamic";

// 첫 화면: 대회 목록 전부(시작 전·진행 중·끝남, 쪽 나누기 없음)와 로그인(공고 2.6.1항)
export default async function Home() {
  const { supabase, user, profile } = await getViewer();
  if (user && !profile) redirect("/onboarding");

  const { data: contests, error } = await supabase
    .from("qz_contests")
    .select("id, title, starts_at, ends_at")
    .order("starts_at", { ascending: false });

  const now = new Date();

  return (
    <>
      {!user && <LoginForm />}

      <h1>대회 목록</h1>
      {profile?.role === "setter" && (
        <p>
          <Link href="/contests/new" data-testid="contest-new">
            대회 열기
          </Link>
        </p>
      )}
      {error && <p className="notice">대회 목록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>}
      {contests && contests.length === 0 && <p className="muted">아직 열린 대회가 없습니다.</p>}
      <ul className="plain contest-list">
        {(contests ?? []).map((c) => {
          const status = contestStatus(c.starts_at, c.ends_at, now);
          return (
            <li key={c.id} className="card">
              <Link href={`/contests/${c.id}`} data-testid="contest-link">
                {c.title}
              </Link>
              <span className={`badge badge-${status}`}>{STATUS_LABEL[status]}</span>
              <div className="muted small">
                {formatKst(c.starts_at)} ~ {formatKst(c.ends_at)} (한국 시각)
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
