import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "공정한 퀴즈 대회",
  description: "출제자가 대회를 열고 응시자가 제한 시간 안에 푸는 퀴즈 대회",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            공정한 퀴즈 대회
          </Link>
        </header>
        <main className="site-main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
