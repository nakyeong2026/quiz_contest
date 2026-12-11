import Link from "next/link";

// 모든 화면 아래쪽: 커밋 번호(build-sha)와 제출자(submitter)(공고 2.6.9항, PRD F-03)
export function Footer() {
  const sha = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA;
  const shortSha = sha ? sha.slice(0, 7) : "local";
  return (
    <footer className="site-footer">
      <Link href="/">대회 목록으로</Link>
      <span>
        커밋 <span data-testid="build-sha">{shortSha}</span>
      </span>
      <span data-testid="submitter">1952 안나경</span>
    </footer>
  );
}
