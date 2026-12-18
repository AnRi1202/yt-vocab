import type { Metadata } from "next";
import Link from "next/link";
import { SessionToken } from "@/components/SessionToken";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "yt-vocab",
  description: "日常や動画で出会った英語を保存して復習するアプリ",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ja"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <body className="flex h-full flex-col overflow-hidden bg-neutral-950 text-neutral-100">
        <header className="flex items-center gap-4 border-b border-neutral-800 px-4 py-2">
          <Link href="/" className="shrink-0 font-bold text-amber-400">yt-vocab</Link>
          <nav className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-neutral-400">
            <Link href="/" className="hover:text-neutral-100">
              学習
            </Link>
            <Link href="/test" className="hover:text-neutral-100">
              復習
            </Link>
            <Link href="/words" className="hover:text-neutral-100">
              単語リスト
            </Link>
            <Link href="/watch" className="hover:text-neutral-100">
              動画
            </Link>
            <Link href="/settings" className="hover:text-neutral-100">
              設定
            </Link>
          </nav>
        </header>
        <SessionToken />
        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
      </body>
    </html>
  );
}
