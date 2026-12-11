import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/OnboardingForm";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const { user, profile } = await getViewer();
  if (!user) redirect("/login");
  if (profile) redirect("/");

  // 기본값은 깃허브 로그인 아이디(user_name). 본명(full_name)이나 이메일은 쓰지 않는다(PRD 표시 이름 규칙).
  const meta = user.user_metadata ?? {};
  const raw = typeof meta.user_name === "string" ? meta.user_name : "";
  const defaultName = raw.slice(0, 40);

  return (
    <>
      <h1>처음 오셨군요</h1>
      <p>표시 이름과 역할을 정해 주세요. 역할은 처음 한 번만 고를 수 있습니다.</p>
      <OnboardingForm defaultName={defaultName} />
    </>
  );
}
