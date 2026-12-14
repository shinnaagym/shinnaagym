import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 루트(/)는 더 이상 이 저장소의 공개 랜딩 페이지가 아니다 — 실제 운영
  // 중인 예약 사이트(별도 배포)로 영구 리다이렉트한다.
  async redirects() {
    return [
      {
        source: "/",
        destination: "https://shinnaagym-booking.vercel.app/",
        permanent: true,
      },
    ];
  },
  // public/ 정적 파일(manifest, 아이콘)은 기본적으로 max-age=0이라 페이지를
  // 옮겨다닐 때마다(대시보드→재등록→문진표 등) 매번 서버에 재검증 요청을
  // 보낸다. 자주 안 바뀌는 파일들이라 하루 정도는 재검증 없이 그대로 써도
  // 되므로, 세션 내 중복 요청을 없애도록 캐시 기간을 넉넉히 준다.
  async headers() {
    const cacheControl = { key: "Cache-Control", value: "public, max-age=86400" };
    return [
      "/admin-manifest.webmanifest",
      "/icon-192.png",
      "/icon-512.png",
      "/apple-icon.png",
      "/favicon.ico",
    ].map((source) => ({ source, headers: [cacheControl] }));
  },
};

export default nextConfig;
