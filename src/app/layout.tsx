import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Footer } from "@/components/Footer";
import { LogoutButton } from "@/components/LogoutButton";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "공정한 퀴즈 대회",
  description: "출제자가 대회를 열고 응시자가 제한 시간 안에 푸는 퀴즈 대회",
};

const ROLE_LABEL = { setter: "출제자", player: "응시자" } as const;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { user, profile } = await getViewer();
  return (
    <html lang="ko">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            공정한 퀴즈 대회
          </Link>
          <nav className="who">
            {user ? (
              <>
                <span className="muted">
                  {profile ? `${profile.display_name} (${ROLE_LABEL[profile.role]})` : "역할을 고르지 않음"}
                </span>
                <LogoutButton />
              </>
            ) : (
              <Link href="/login">로그인</Link>
            )}
          </nav>
        </header>
        <main className="site-main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
