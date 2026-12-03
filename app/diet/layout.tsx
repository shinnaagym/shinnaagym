import type { Metadata } from "next";
import Link from "next/link";

// 식단 플래너는 예약 홈페이지·관리자 화면과 분리된 독립 사이트처럼 쓴다.
// 로그인만 관리자 비밀번호를 같이 쓴다.
export const metadata: Metadata = {
  title: "신나아짐 식단 플래너",
  description: "회원님 정보를 입력하면 그램 단위 맞춤 식단을 자동으로 짜주는 트레이너용 도구",
  robots: { index: false, follow: false },
};

export default function DietLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 flex flex-col bg-[#f4f6f2]">
      <header className="no-print sticky top-0 z-20 border-b border-[#dfe6dc] bg-[#f4f6f2]/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Link href="/diet" className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#2f5d4a] text-sm font-bold text-white">식</span>
            <span className="font-semibold tracking-tight text-ink">
              신나아짐 <span className="text-[#2f5d4a]">식단 플래너</span>
            </span>
          </Link>
          <Link
            href="/diet/new"
            className="rounded-full bg-[#2f5d4a] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#244a3a] transition"
          >
            + 새 회원
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">{children}</main>
    </div>
  );
}
