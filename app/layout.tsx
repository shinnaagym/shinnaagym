import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import "./globals.css";

const GA_MEASUREMENT_ID = "G-R59KL6NGYV";

const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  variable: "--font-pretendard",
  weight: "45 920",
  display: "swap",
});

// 회원용 페이지 제목에 쓰는 세리프(Gowun Batang)는 next/font/google 대신
// 일반 <link> 태그로 불러온다. next/font/google은 빌드 시점에 Google
// 서버에서 폰트 파일을 직접 내려받는데, Vercel 빌드 환경에서 그 요청이
// 실패하면 빌드 자체가 통째로 실패한다(실제로 이 문제로 배포가 깨진 적이
// 있음). 브라우저가 런타임에 직접 불러오는 방식으로 바꿔 빌드 시 네트워크
// 의존을 없앤다. 이 폰트는 회원용 페이지(app/my/[token]/layout.tsx)에서만
// 쓰이므로, 렌더링을 막는 <link>는 여기(모든 페이지에 적용되는 루트
// 레이아웃)가 아니라 그 세그먼트에서만 불러온다 — /admin 하위 페이지들이
// 쓰지도 않는 외부 폰트 요청을 매번 기다릴 이유가 없다.

const SITE_TITLE = "신나아짐 예약 사이트";
const SITE_DESCRIPTION = "전 직원이 물리치료사인 프리미엄 PT 스튜디오, 신나아짐의 예약 페이지입니다.";

export const metadata: Metadata = {
  metadataBase: new URL("https://shinnaagym.vercel.app"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    type: "website",
    locale: "ko_KR",
  },
  // 사파리에서 "홈 화면에 추가"로 설치했을 때 브라우저 주소창 없이 앱처럼
  // 열리게 하는 설정. 홈 화면 아이콘 이름과 상단 상태바 스타일을 지정한다.
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "신나아짐",
  },
};

export const viewport: Viewport = {
  themeColor: "#f6f1e7",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className={`${pretendard.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-paper text-ink">
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
          strategy="afterInteractive"
        />
        <Script id="ga4-init" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            window.gtag = gtag;
            gtag('js', new Date());
            gtag('config', '${GA_MEASUREMENT_ID}');
          `}
        </Script>
        {children}
      </body>
    </html>
  );
}
