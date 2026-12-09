# 신나아짐 사전예약

전 직원이 물리치료사인 프리미엄 PT 스튜디오 "신나아짐"의 오픈 전 사전예약 웹앱입니다.
Next.js(App Router) + Postgres로 만들어졌고, Vercel에 배포하는 것을 기준으로 구성했습니다.

## 기능

- 소개 페이지: 브랜드 소개, 신뢰 포인트, 사전예약 안내
- 예약 폼: 성함 / 나이 / 연락처 / 운동 목적(재활·체형교정·다이어트·근력 증진·키성장 다중 선택) + 한 줄 설명
- 예약 달력: 오늘부터 90일 이내, 매일 09:00~22:00을 1시간 단위로 예약. 이미 예약된 시간과
  오늘 날짜의 지난 시간은 자동으로 마감 처리되어 선택할 수 없습니다. 동시에 두 명이 같은
  시간을 예약하는 것은 DB의 `UNIQUE(reservation_date, reservation_hour)` 제약으로 막습니다.
- 관리자 페이지(`/admin`): 비밀번호로 로그인 후 전체 예약 목록 확인 및 취소(삭제) 가능.
  기본 비밀번호는 `shin`이며, `ADMIN_PASSWORD` 환경변수로 바꿀 수 있습니다.
- 예약 알림: `FORMSPREE_ENDPOINT`를 설정하면 새 예약이 접수될 때마다 Formspree를 통해
  연결된 Gmail로 알림 메일이 발송됩니다.

## 식단 플래너 (`/diet`)

트레이너용 회원 맞춤 식단 도구입니다(예약 홈페이지·관리자 화면과 분리된 별도 화면, 로그인은 관리자 비밀번호 공용).

- 회원 정보(신체·목표·운동·식사 시간과 장소·알레르기·질환·취향)를 저장하고, 7일치 그램 단위 식단을 자동 생성·저장·인쇄합니다.
- 계산 로직: `lib/diet/calc.ts`(칼로리·탄단지), `lib/diet/planner.ts`(메뉴·그램), 음식 DB: `lib/diet/foods.ts`
- DB: `diet_clients`, `diet_plans` 테이블(앱이 자동 생성)

## 결혼 준비 공유 공간 (`/wedding`)

초대받은 사람만 들어올 수 있는 커플용 결혼 준비 사이트입니다(예약 홈페이지·관리자 화면과 완전히 분리, 검색 노출 안 함).

- 처음 접속하면 "공간 만들기" 화면이 나옵니다. 이름과 **관리자 비밀번호(`ADMIN_PASSWORD`)**를 넣어야 개설돼서 아무나 첫 주인이 될 수 없습니다.
- 마이 탭에서 초대 링크를 만들어 보내면, 링크를 받은 사람만 이름만 정해 가입합니다(1회용, 7일 만료). **비밀번호는 선택** — 한 번 들어온 기기는 400일 동안 비밀번호 없이 바로 들어옵니다.
- 새 기기에서 들어가야 하면 이름 옆 "🔑 로그인 링크"(본인 것은 누구나, 다른 사람 것은 개설자만)를 보내면 열자마자 그 사람으로 들어옵니다(1회용). 비밀번호를 정해둔 사람은 이름+비밀번호로도 로그인할 수 있습니다. 개설자는 구성원을 내보낼 수 있습니다.
- 탭 순서: 캘린더(앱을 열면 첫 화면) · 가계부 · 여행 · 결혼예산 · 우리
- 우리(예전 홈+마이): 처음 만난 날 D+, 결혼식 D-, 처음 만난 날 기준 100일 단위·N주년 자동 디데이(만난 날=1일째), 생일·기념일 디데이(매년 반복). 해별로 보여주고(‹ ›), 올해는 지난 디데이를 접어둠. 아래에 설정(우리의 날짜·함께하는 사람·휴대폰 알림·내 정보·로그아웃). `/wedding`은 캘린더로, `/wedding/my`는 우리 탭으로 이동
- ✈️ 여행: 여행(이름·장소·기간·메모) 목록, 일차별 일정(시간·장소·메모), 준비물 체크리스트(우리/나/상대별, 진행률). 여행 기간은 캘린더에도 표시
- 캘린더: 나/상대/우리 일정, 하루종일, 반복(매일·매주·매월·매년), 색상, 같은 일정 만들기
- ☑️ 할일·◎ 습관: 캘린더 탭 위쪽에서 캘린더/할일/습관 화면 전환. + 버튼 → 일정·할일·습관 중 골라 만들기. 할일은 날짜 하루짜리 체크 항목(체크 못 하면 다음 날로 계속 미뤄짐, "↪ 12/5부터 미룬 할일" 표시, `first_date`; 캘린더 화면 칸에는 안 보이고, 할일 화면은 할일만 표시된 달력), 습관은 고른 요일마다 반복되고 날짜별로 체크(달력 칸에 오늘까지 ◎ 2/3 달성 표시, 🔥 연속 일수). 나/상대/우리 필터 공통 · DB: `wedding_todos`, `wedding_habits`, `wedding_habit_checks`
- 📱 잠금화면 위젯: 웹앱은 iOS 위젯을 직접 못 만들어서 무료 앱 Scriptable을 쓴다. 우리 탭 "잠금화면 위젯"에서 스크립트를 복사해 붙여넣으면, 개인 비밀 주소(`/api/wedding/widget?t=…`, `wedding_members.widget_token`)에서 내 것+우리 것 오늘 할일(또는 습관)을 읽어 잠금화면/홈 화면 위젯으로 보여준다. 위젯을 누르면 Scriptable 안에서 체크 목록이 열려 바로 체크(같은 비밀 주소로 POST). Parameter `calendar`이면 홈 화면 달력 위젯(큰=한 달, 중간=이번 주, 작은=작은 달력, `?view=cal`). "주소 새로 만들기"로 예전 주소를 끊을 수 있음. 스크립트: `lib/wedding/widget-script.ts`
- 가계부: 사람별 월급·수입(지난달 복사), 고정비(나/상대/공동, 시작 월), 지출 내역, 투자·적금 기록(올해·전체 누적), 월별 요약·고정비/지출/투자/적금 비율 도넛, 제목(날짜)을 누르면 한 해 12개월 합산 보기
- 💑 데이트 통장: 고정비 카테고리 '데이트 통장'으로 각자 매달 입금액을 정하면 개인→우리 이동으로 처리(둘 합산엔 중복 없음). '우리'로 적은 지출·투자·적금이 통장에서 빠지고, 입금 시작 월부터의 누적 잔액과 이번 달 남은 돈을 보여줌(공동 고정비는 제외)
- 결혼 예산: 예식장·스드메·신혼여행 등 항목별 예산 vs 실제 금액, 결제 여부·기한
- 🔔 휴대폰 알림(웹 푸시): 마이 탭에서 각자 자기 기기에서 켬(아이폰은 홈 화면에 추가한 앱에서만, iOS 16.4+). 매일 아침 8시쯤(Vercel Cron `/api/cron/wedding-reminders`, UTC 23시) 디데이 7·3·1일 전·당일, 오늘 일정(개인 일정은 본인, 우리 일정은 모두), 결혼 예산 결제일 3일 전·당일을 알리고, 상대방이 가계부·일정을 새로 등록하면 바로 알림. 종류별로 끄고 켤 수 있음. VAPID 키는 처음 쓸 때 자동 생성돼 `wedding_settings`에 저장(환경변수 불필요), 서비스 워커는 `public/wedding-sw.js`
- 코드: `app/wedding/`, `app/api/wedding/`, `lib/wedding/` · DB: `wedding_*` 테이블(앱이 자동 생성)

## 로컬 개발

```bash
npm install
cp .env.local.example .env.local   # 아래 "환경변수" 참고해 값 채우기
npm run dev
```

`http://localhost:3000` 에서 확인, 관리자 페이지는 `http://localhost:3000/admin`.

## Vercel 배포 방법

1. 이 저장소를 GitHub에서 Vercel로 Import 합니다. (New Project → 이 저장소 선택)
2. Vercel 프로젝트의 **Storage** 탭에서 **Postgres**(Neon 기반) 데이터베이스를 하나
   생성하고 프로젝트에 연결합니다. 연결하면 `POSTGRES_URL` 환경변수가 자동으로
   설정됩니다. (테이블은 앱이 처음 DB에 접근할 때 자동으로 생성되므로 별도 마이그레이션이
   필요 없습니다.)
3. 프로젝트 **Settings → Environment Variables**에서 아래 값을 추가합니다.
   - `ADMIN_PASSWORD` — 관리자 비밀번호 (기본값 `shin`. 다른 값으로 바꾸고 싶다면 설정)
   - `ADMIN_SESSION_SECRET` — 임의의 긴 무작위 문자열(32자 이상 추천). 관리자 로그인
     세션 쿠키에 서명할 때 사용합니다. 예: `openssl rand -hex 32` 로 생성 가능.
   - `FORMSPREE_ENDPOINT` — (선택) 예약 알림 메일을 받고 싶다면 설정. 아래 "예약 알림 메일
     설정하기" 참고.
4. Deploy를 누르면 끝입니다. 이후 `main`(또는 배포 브랜치)에 푸시할 때마다 자동 배포됩니다.

## 환경변수

| 변수 | 필수 | 설명 |
| --- | --- | --- |
| `POSTGRES_URL` | 예 | Postgres 연결 문자열. Vercel Storage에서 Postgres를 연결하면 자동으로 설정됩니다. 로컬 개발 시 직접 채워주세요. |
| `ADMIN_PASSWORD` | 아니오 | 관리자 로그인 비밀번호. 기본값은 `shin`입니다. |
| `ADMIN_SESSION_SECRET` | 배포 시 권장 | 관리자 세션 쿠키 서명용 비밀 키. 설정하지 않으면 개발용 기본값이 쓰이므로, 운영 배포 전에는 꼭 설정해주세요. |
| `FORMSPREE_ENDPOINT` | 아니오 | Formspree 폼 엔드포인트(`https://formspree.io/f/xxxxxxxx`). 설정하면 새 예약마다 이메일 알림을 보냅니다. |
| `NEXT_PUBLIC_GA_ID` | 아니오 | Google Analytics(GA4) 측정 ID(`G-XXXXXXXXXX`). 설정하면 사전예약 랜딩 페이지에서 방문·예약 퍼널 이벤트를 전송합니다. |

## 예약 알림 메일 설정하기

새 예약이 들어올 때마다 Gmail로 알림을 받고 싶다면:

1. [formspree.io](https://formspree.io) 에서 Gmail 계정으로 가입/로그인합니다.
2. **New Form**으로 새 폼을 만들고, 알림 받을 이메일이 본인 Gmail인지 확인합니다.
3. 폼 설정 화면에 나오는 **Endpoint** 주소(`https://formspree.io/f/xxxxxxxx` 형태)를 복사합니다.
4. Vercel 프로젝트 **Settings → Environment Variables**에 `FORMSPREE_ENDPOINT` 이름으로
   위 주소를 추가하고 Production에 적용한 뒤 Redeploy 합니다.
5. 이후 예약이 접수될 때마다 해당 Gmail로 알림 메일이 도착합니다.

(예약 목록 자체는 이미 `/admin` 관리자 페이지에서 언제든 확인할 수 있습니다. Formspree는
"새 예약이 들어왔다"는 실시간 이메일 알림용입니다.)

## GA4(구글 애널리틱스) 연결하고 전환 퍼널 보기

1. GA4 속성에서 측정 ID(`G-XXXXXXXXXX`)를 확인합니다.
2. Vercel 프로젝트 **Settings → Environment Variables**에 `NEXT_PUBLIC_GA_ID` 이름으로
   위 ID를 추가합니다. **Production 환경에만** 적용하는 걸 권장합니다 — 프리뷰/로컬까지
   같이 켜면 테스트 트래픽이 실제 GA 속성에 섞입니다.
3. Redeploy 하면 사전예약 랜딩 페이지(`app/page.tsx`)에만 GA가 로드됩니다. 관리자
   페이지(`/admin` 하위)는 대상이 아니라서 직원 사용은 잡히지 않습니다.

예약 폼 자체는 이제 이 레포가 아니라 `shinnaagym-booking.vercel.app`(신나아짐 링크
페이지)에 있습니다. 이 앱은 `/api/reservations`로 예약 데이터만 받아서 저장·알림·
스케줄 연동을 처리합니다 — 예약 단계별 GA4 전환 퍼널을 보려면 그쪽에 트래킹을
붙여야 합니다.

## 소개 문구 속 정보 수정하기

`app/page.tsx`의 `<footer>` 영역에 연락처(`010-6859-6114`)가 들어가 있습니다.
정확한 주소와 오픈일이 정해지면 같은 파일의 footer 문구를 원하는 내용으로 바꿔주세요.

## 폴더 구조

```
app/
  page.tsx                     # 랜딩 페이지 (소개) — 예약 버튼은 shinnaagym-booking.vercel.app으로 연결
  components/
    PulseLine.tsx               # 시그니처 그래픽
  admin/
    page.tsx                   # 관리자 로그인
    login-form.tsx
    dashboard/page.tsx          # 예약 목록 (인증 필요)
    dashboard/reservation-table.tsx
  api/
    reservations/route.ts      # 공개: 예약 가능 여부 조회(GET) / 예약 생성(POST)
    admin/login/route.ts        # 관리자 로그인
    admin/logout/route.ts
    admin/reservations/route.ts # 관리자 전용: 목록 조회(GET) / 취소(DELETE)
lib/
  db.ts                        # Postgres 연결 + 스키마 자동 생성
  auth.ts                      # 관리자 세션 쿠키 서명/검증
  reservations.ts               # 예약 가능 여부 조회 헬퍼
  notify.ts                     # Formspree 예약 알림 메일 전송
  constants.ts                  # 영업시간, 운동 목적 옵션 등
  date.ts                      # KST 기준 날짜 유틸 (오늘 날짜/현재 시각)
```
