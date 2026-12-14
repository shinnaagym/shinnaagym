// 회원용 페이지(내 운동 기록 등)의 제목에 쓰는 세리프(Gowun Batang)를 여기서
// 불러온다. next/font/google 대신 일반 <link> 태그를 쓰는 이유는
// app/layout.tsx의 주석 참고 — Vercel 빌드 시 Google 서버 요청이 실패하면
// 빌드가 통째로 깨질 수 있어서다. /admin 하위 페이지들은 이 폰트를 안
// 쓰므로, 모든 페이지에 적용되는 루트 레이아웃이 아니라 이 세그먼트에서만
// 불러온다.
export default function MyTokenLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&display=swap"
      />
      {children}
    </>
  );
}
