import type { Metadata, Viewport } from "next";

// 결혼 준비 공유 공간 — 예약 홈페이지·관리자 화면과 완전히 분리된, 초대받은
// 사람만 들어올 수 있는 별도 사이트처럼 쓴다. 검색엔진 노출도 막는다.
export const metadata: Metadata = {
  title: "우리의 결혼 준비",
  description: "초대받은 사람만 볼 수 있는 결혼 준비 공유 공간",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "결혼 준비" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function WeddingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 bg-[#f2f3f5]">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-white text-[#222] shadow-sm">
        {children}
      </div>
    </div>
  );
}
