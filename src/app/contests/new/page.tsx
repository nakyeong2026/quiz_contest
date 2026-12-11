import Link from "next/link";
import { redirect } from "next/navigation";
import { NewContestForm } from "@/components/NewContestForm";
import { ResultProvider } from "@/components/Result";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

// 대회 열기 화면(공고 2.6.3항 contest-new가 가리키는 곳). 출제자만 쓸 수 있다.
// 응시자가 열면 양식 대신 안내를 보인다. 저장 요청 자체는 DB 함수가 출제자인지 다시 검사한다.
export default async function NewContestPage() {
  const { user, profile } = await getViewer();
  if (!user) redirect("/login");
  if (!profile) redirect("/onboarding");

  return (
    <>
      <h1>대회 열기</h1>
      {profile.role === "setter" ? (
        <ResultProvider>
          <NewContestForm />
        </ResultProvider>
      ) : (
        <p className="result" data-testid="result">
          막힘: 출제자만 대회를 열 수 있습니다. 응시자는 <Link href="/">대회 목록</Link>에서 대회를 골라 응시합니다.
        </p>
      )}
    </>
  );
}
