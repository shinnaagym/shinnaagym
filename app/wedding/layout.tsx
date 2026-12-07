import type { Metadata, Viewport } from "next";

// 결혼 준비 공유 공간 — 예약 홈페이지·관리자 화면과 완전히 분리된, 초대받은
// 사람만 들어올 수 있는 별도 사이트처럼 쓴다. 검색엔진 노출도 막는다.
// 링크 미리보기(카톡 등)에 루트 레이아웃의 "신나아짐 예약 사이트" 제목이 따라오지 않도록
// openGraph/twitter도 여기서 덮어쓴다. 미리보기 사진은 이 폴더의
// opengraph-image.jpg / twitter-image.jpg(파일 규칙)가 자동으로 쓰인다.
// 홈 화면에 추가할 때는 루트 manifest(이름 "신나아짐", 시작 주소 "/")가 쓰이지 않도록
// 이 공간 전용 manifest와 아이콘(apple-icon.png, public/wedding/icon-*.png)으로 덮어쓴다.
const TITLE = "종수진♥️";
const DESCRIPTION = "종수진의 결혼 준비 · 캘린더 · 가계부";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: { index: false, follow: false },
  manifest: "/wedding-manifest.webmanifest",
  openGraph: { title: TITLE, description: DESCRIPTION, type: "website", locale: "ko_KR", siteName: TITLE },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  appleWebApp: { capable: true, statusBarStyle: "default", title: TITLE },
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
