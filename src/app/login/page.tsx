import Link from "next/link";
import { LoginForm } from "@/components/LoginForm";
import { LogoutButton } from "@/components/LogoutButton";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

export default async function LoginPage(props: PageProps<"/login">) {
  const { error } = await props.searchParams;
  const { user, profile } = await getViewer();

  if (user) {
    return (
      <>
        <h1>로그인</h1>
        <p>
          {profile ? `${profile.display_name}(으)로 로그인되어 있습니다.` : "로그인되어 있습니다. 역할을 아직 고르지 않았습니다."}
        </p>
        <p>
          {profile ? <Link href="/">대회 목록으로</Link> : <Link href="/onboarding">역할 고르기</Link>}
        </p>
        <LogoutButton />
      </>
    );
  }

  return (
    <>
      <h1>로그인</h1>
      <LoginForm notice={error === "github" ? "깃허브 로그인에 실패했습니다. 다시 시도해 주세요" : undefined} />
    </>
  );
}
