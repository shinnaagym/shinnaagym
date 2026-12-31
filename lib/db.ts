import { Pool, types, type QueryResultRow } from "pg";

// pg는 NUMERIC(OID 1700)을 정밀도 손실 방지를 위해 기본적으로 문자열로 반환한다.
// 이 앱의 NUMERIC 컬럼(sleep_hours, LSI, 부하 유지 기간 등)은 전부 소수 몇 자리
// 수준의 일반 숫자라 정밀도 손실 우려가 없으므로, number로 파싱해 TS 타입과
// 실제 런타임 값이 일치하도록 한다.
types.setTypeParser(1700, (value: string) => (value === null ? null : parseFloat(value)));

// ⚠️ 실제로 운영 데이터가 들어있는 DB는 접두사 없는 표준 이름 변수
// (POSTGRES_URL 등)를 쓰는 Supabase 연동이다(2026-08 확인). Vercel
// 프로젝트에 스토리지 이름이 접두사로 붙은 변수(예: `내프로젝트명_POSTGRES_URL`)를
// 만드는 다른 Postgres 연동(예: 쓰지 않는 Neon 연동)이 함께 붙어있을 수
// 있는데, 그건 이 앱이 실제로 쓰는 DB가 아니다 — 스키마도, 회원 데이터도
// 전부 표준 이름 변수 쪽에 있다. 아래에서 표준 이름을 접두사 붙은 이름보다
// 먼저 찾는 순서를 절대 바꾸면 안 된다 — 바꾸면 배포 즉시 비어있는(또는
// 쓰지 않는) DB로 조용히 연결이 바뀌어, 회원 데이터가 전부 사라진 것처럼
// 보이는 사고로 이어진다. 접두사 붙은 변수 검색은 어디까지나 "이 프로젝트에
// 표준 이름 연동이 하나도 없을 때"를 위한 폴백이다.
function resolveConnectionString(): string | undefined {
  const direct =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL_NON_POOLING;
  if (direct) return direct;

  const prefixedKey = Object.keys(process.env).find((key) =>
    /(^|_)POSTGRES_URL$/.test(key) || /(^|_)DATABASE_URL$/.test(key),
  );
  return prefixedKey ? process.env[prefixedKey] : undefined;
}

const rawConnectionString = resolveConnectionString();

// 연결 문자열에 sslmode=require 등이 포함되어 있으면 최신 pg가 이를
// verify-full(인증서 완전 검증)로 취급해 아래의 명시적 ssl 옵션을 무시하고
// "self-signed certificate in certificate chain" 에러를 낸다. sslmode를
// 제거해서 아래 ssl 옵션만 적용되도록 한다.
function stripSslMode(raw: string): string {
  try {
    const url = new URL(raw);
    url.searchParams.delete("sslmode");
    return url.toString();
  } catch {
    return raw;
  }
}

const connectionString = rawConnectionString
  ? stripSslMode(rawConnectionString)
  : undefined;

let pool: Pool | undefined;

function getPool(): Pool {
  if (!connectionString) {
    throw new Error(
      "DB 연결 문자열이 없습니다. Vercel 프로젝트의 Storage에서 Postgres를 연결하면 " +
        "POSTGRES_URL 환경변수가 자동으로 설정됩니다. 로컬 개발 시에는 .env.local에 POSTGRES_URL을 넣어주세요.",
    );
  }
  if (!pool) {
    pool = new Pool({
      connectionString,
      ssl: /localhost|127\.0\.0\.1/.test(connectionString)
        ? false
        : { rejectUnauthorized: false },
      // 스케줄표 등 일부 페이지는 한 번 로드에 쿼리를 9개까지 동시에(Promise.all)
      // 날린다. 풀의 max를 인위적으로 낮게 잡으면 같은 요청 안에서도 커넥션을
      // 못 구해 대기가 걸려 로딩이 오히려 느려진다(실제로 이렇게 max:3으로
      // 좁혔다가 체감 로딩이 느려져서 되돌림). pg 기본값(10)을 그대로 쓴다 —
      // 여러 서버리스 인스턴스가 동시에 뜨는 트래픽 폭증 상황에서의 커넥션
      // 한도 초과는, 필요해지면 낮은 max보다 Neon의 풀링 연결 문자열(pgbouncer)
      // 사용 여부를 먼저 확인하는 쪽으로 해결하는 게 맞다.
      //
      // 다만 정말로 순간적인 트래픽 폭증으로 커넥션을 못 구하는 극단적인
      // 상황에 대비해, 무한정 기다리지 않고 10초 안에 명확한 에러로 실패하도록
      // 한다(화면이 끝없이 로딩 중으로 멈춰있는 것보다 낫다).
      connectionTimeoutMillis: 10_000,
    });
  }
  return pool;
}

let schemaReady: Promise<void> | null = null;

// 2026년 대한민국 공휴일 추정치(설날·부처님오신날·추석 등 음력 기반 날짜는 추정입니다).
// 정확한 날짜는 관리자 화면(공휴일 관리)에서 언제든 추가·삭제할 수 있습니다.
const SEED_HOLIDAYS_2026: Array<[string, string, boolean]> = [
  ["2026-01-01", "신정", false],
  ["2026-02-16", "설날 연휴", true],
  ["2026-02-17", "설날", true],
  ["2026-02-18", "설날 연휴", true],
  ["2026-03-01", "삼일절", false],
  ["2026-05-05", "어린이날", false],
  ["2026-05-24", "부처님오신날(추정)", false],
  ["2026-06-06", "현충일", false],
  ["2026-08-15", "광복절", false],
  ["2026-09-24", "추석 연휴(추정)", true],
  ["2026-09-25", "추석(추정)", true],
  ["2026-09-26", "추석 연휴(추정)", true],
  ["2026-10-03", "개천절", false],
  ["2026-10-09", "한글날", false],
  ["2026-12-25", "성탄절", false],
];

// 2027년 대한민국 공휴일 추정치(설날·부처님오신날·추석 등 음력 기반 날짜는 추정입니다).
// 정확한 날짜는 관리자 화면(공휴일 관리)에서 언제든 추가·삭제할 수 있습니다. 설날·
// 추석 연휴가 일요일과 겹치면(2027년엔 설날 연휴 마지막 날인 2/7이 일요일) 대체공휴일을
// 함께 넣었다(2/8 월요일). 그 외 공휴일(삼일절·현충일·광복절·개천절)이 토·일요일과
// 겹치는 경우의 대체공휴일은 넣지 않았습니다 — 필요하면 관리자가 직접 추가하세요.
const SEED_HOLIDAYS_2027: Array<[string, string, boolean]> = [
  ["2027-01-01", "신정", false],
  ["2027-02-05", "설날 연휴", true],
  ["2027-02-06", "설날", true],
  ["2027-02-07", "설날 연휴", true],
  ["2027-02-08", "설날 대체공휴일", true],
  ["2027-03-01", "삼일절", false],
  ["2027-05-05", "어린이날", false],
  ["2027-05-13", "부처님오신날(추정)", false],
  ["2027-06-06", "현충일", false],
  ["2027-08-15", "광복절", false],
  ["2027-09-14", "추석 연휴(추정)", true],
  ["2027-09-15", "추석(추정)", true],
  ["2027-09-16", "추석 연휴(추정)", true],
  ["2027-10-03", "개천절", false],
  ["2027-10-09", "한글날", false],
  ["2027-12-25", "성탄절", false],
];

// 스키마 마이그레이션(테이블 생성 + 60여 개 ALTER/INDEX 체크)을 매 콜드 스타트마다
// 다시 실행하면, 이미 다 적용되어 있어 사실상 아무 것도 안 바뀌는 경우에도 그
// 왕복 자체가 체감 로딩 지연에 더해진다. schema_migrations 테이블에 버전을
// 기록해두고, 이미 최신이면(대부분의 요청) 가벼운 SELECT 한 번으로 끝내고
// 무거운 CREATE/ALTER 블록 전체는 건너뛴다. 아래 마이그레이션 내용을 바꿀
// 때는(컬럼/인덱스 추가 등) 반드시 이 숫자를 올려야 다음 콜드 스타트에서
// 실제로 적용된다.
const SCHEMA_VERSION = 75;

function runFullMigration(): Promise<void> {
  return getPool()
    .query(
      `
        CREATE TABLE IF NOT EXISTS reservations (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          age INTEGER NOT NULL,
          phone TEXT NOT NULL,
          purposes TEXT[] NOT NULL,
          purpose_note TEXT NOT NULL DEFAULT '',
          reservation_date TEXT NOT NULL,
          reservation_hour INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (reservation_date, reservation_hour)
        );

        CREATE TABLE IF NOT EXISTS coaches (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          phone TEXT NOT NULL DEFAULT '',
          active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS holidays (
          holiday_date TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          closed BOOLEAN NOT NULL DEFAULT false
        );

        CREATE TABLE IF NOT EXISTS members (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          coach_id INTEGER REFERENCES coaches(id),
          notes TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'active',
          token TEXT NOT NULL UNIQUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS packages (
          id SERIAL PRIMARY KEY,
          member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          total_sessions INTEGER NOT NULL,
          price INTEGER NOT NULL DEFAULT 0,
          purchased_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          note TEXT NOT NULL DEFAULT '',
          payment_method TEXT NOT NULL DEFAULT 'card'
        );

        CREATE TABLE IF NOT EXISTS class_sessions (
          id SERIAL PRIMARY KEY,
          member_id INTEGER REFERENCES members(id) ON DELETE CASCADE,
          coach_id INTEGER NOT NULL REFERENCES coaches(id),
          session_date TEXT NOT NULL,
          session_hour INTEGER NOT NULL,
          status TEXT NOT NULL DEFAULT 'reserved',
          memo TEXT NOT NULL DEFAULT '',
          entry_type TEXT NOT NULL DEFAULT 'session',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (coach_id, session_date, session_hour)
        );

        CREATE TABLE IF NOT EXISTS fixed_slots (
          id SERIAL PRIMARY KEY,
          member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          weekday INTEGER NOT NULL, -- 0=월 ... 6=일
          hour INTEGER NOT NULL,
          slot_type TEXT NOT NULL DEFAULT 'fixed', -- 'fixed' | 'flexible'
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (member_id, weekday, hour)
        );

        CREATE TABLE IF NOT EXISTS assessments (
          id SERIAL PRIMARY KEY,
          member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          evaluator_name TEXT NOT NULL DEFAULT '',
          evaluated_at TEXT NOT NULL DEFAULT '',
          movements JSONB NOT NULL DEFAULT '{}'::jsonb,
          core_note TEXT NOT NULL DEFAULT '',
          squat_note TEXT NOT NULL DEFAULT '',
          overhead_squat_note TEXT NOT NULL DEFAULT '',
          pushup_note TEXT NOT NULL DEFAULT '',
          hip_hinge_note TEXT NOT NULL DEFAULT '',
          balance_note TEXT NOT NULL DEFAULT '',
          ybt_note TEXT NOT NULL DEFAULT '',
          custom_functional_tests JSONB NOT NULL DEFAULT '[]'::jsonb,
          pain_trigger_note TEXT NOT NULL DEFAULT '',
          pain_scale INTEGER,
          pain_triggers JSONB NOT NULL DEFAULT '[]'::jsonb,
          exercise_performance JSONB NOT NULL DEFAULT '[]'::jsonb,
          odi_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          ndi_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          quickdash_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          koos12_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          faam_adl_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          faam_sports_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          nprs_rest INTEGER,
          nprs_activity INTEGER,
          functional_test_pain_free JSONB NOT NULL DEFAULT '{}'::jsonb,
          hop_test_lsi NUMERIC,
          cmj_lsi NUMERIC,
          hamstring_lsi NUMERIC,
          asymptomatic_loading_weeks NUMERIC,
          startback_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS contracts (
          id SERIAL PRIMARY KEY,
          member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          entry_type TEXT NOT NULL DEFAULT 'new', -- 'new' | 'renewal'
          pt_type TEXT NOT NULL DEFAULT '1:1',
          total_sessions INTEGER NOT NULL DEFAULT 0,
          price INTEGER NOT NULL DEFAULT 0,
          payment_method TEXT NOT NULL DEFAULT 'card',
          rrn_front_encrypted TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          visit_channel TEXT NOT NULL DEFAULT '',
          visit_channel_referrer_name TEXT NOT NULL DEFAULT '',
          purposes TEXT[] NOT NULL DEFAULT '{}',
          purpose_other TEXT NOT NULL DEFAULT '',
          option_note TEXT NOT NULL DEFAULT '',
          start_date TEXT NOT NULL DEFAULT '',
          privacy_consent BOOLEAN NOT NULL DEFAULT false,
          signature_data_url TEXT,
          signed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS intake_questionnaires (
          id SERIAL PRIMARY KEY,
          member_id INTEGER NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE,
          intake_name TEXT NOT NULL DEFAULT '',
          age INTEGER,
          phone TEXT NOT NULL DEFAULT '',
          visit_channel TEXT NOT NULL DEFAULT '',
          visit_channel_referrer_name TEXT NOT NULL DEFAULT '',
          visit_channel_other TEXT NOT NULL DEFAULT '',
          exercise_purposes TEXT[] NOT NULL DEFAULT '{}',
          exercise_purpose_other TEXT NOT NULL DEFAULT '',
          stance_leg TEXT NOT NULL DEFAULT '',
          leg_cross TEXT NOT NULL DEFAULT '',
          sleep_position TEXT NOT NULL DEFAULT '',
          sleep_positions JSONB NOT NULL DEFAULT '[]'::jsonb,
          frequent_movement TEXT NOT NULL DEFAULT '',
          sleep_hours NUMERIC,
          sleep_quality TEXT NOT NULL DEFAULT '',
          stress_level TEXT NOT NULL DEFAULT '',
          drinking BOOLEAN NOT NULL DEFAULT false,
          smoking BOOLEAN NOT NULL DEFAULT false,
          other_notes TEXT NOT NULL DEFAULT '',
          pain_onset_period TEXT NOT NULL DEFAULT '',
          pain_onset_type TEXT NOT NULL DEFAULT '',
          pain_moi TEXT NOT NULL DEFAULT '',
          pain_movements JSONB NOT NULL DEFAULT '[]'::jsonb,
          pain_cycle_situation TEXT NOT NULL DEFAULT '',
          pain_cycle_morning TEXT NOT NULL DEFAULT '',
          pain_cycle_noon TEXT NOT NULL DEFAULT '',
          pain_cycle_evening TEXT NOT NULL DEFAULT '',
          pain_cycle_night TEXT NOT NULL DEFAULT '',
          pain_characteristics JSONB NOT NULL DEFAULT '[]'::jsonb,
          pain_characteristics_other TEXT NOT NULL DEFAULT '',
          improve_factors TEXT NOT NULL DEFAULT '',
          worsen_factors TEXT NOT NULL DEFAULT '',
          perceived_cause TEXT NOT NULL DEFAULT '',
          post_pain_action TEXT NOT NULL DEFAULT '',
          past_same_pain_history TEXT NOT NULL DEFAULT '',
          past_treatment TEXT NOT NULL DEFAULT '',
          major_complaint TEXT NOT NULL DEFAULT '',
          minor_complaint TEXT NOT NULL DEFAULT '',
          startback_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          odi_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          ndi_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          quickdash_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          koos12_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          faam_adl_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          faam_sports_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
          body_diagram_front TEXT NOT NULL DEFAULT '',
          body_diagram_back TEXT NOT NULL DEFAULT '',
          body_diagram_left TEXT NOT NULL DEFAULT '',
          body_diagram_right TEXT NOT NULL DEFAULT '',
          body_diagram_feet TEXT NOT NULL DEFAULT '',
          body_diagram_hands TEXT NOT NULL DEFAULT '',
          inbody_weight NUMERIC,
          inbody_skeletal_muscle_mass NUMERIC,
          inbody_body_fat_mass NUMERIC,
          inbody_body_fat_percentage NUMERIC,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS notices (
          id SERIAL PRIMARY KEY,
          category TEXT NOT NULL DEFAULT 'notice', -- 'notice' | 'event'
          title TEXT NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        -- 관리자 전용 가계부(지출 내역). year_month는 'YYYY-MM' 형식으로 저장해
        -- 월별 목록 조회를 간단한 등호 비교로 처리한다.
        CREATE TABLE IF NOT EXISTS expenses (
          id SERIAL PRIMARY KEY,
          year_month TEXT NOT NULL,
          item TEXT NOT NULL,
          amount INTEGER NOT NULL DEFAULT 0,
          quantity INTEGER NOT NULL DEFAULT 1,
          note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_expenses_year_month ON expenses(year_month);

        -- 스케줄표가 쓰던 날짜 무관 공용 메모장. 지금은 날짜별 메모
        -- (daily_schedule_memos)로 대체되어 화면에서 쓰지 않지만, 과거
        -- 기록 보존을 위해 테이블은 지우지 않고 남겨둔다.
        CREATE TABLE IF NOT EXISTS schedule_memos (
          id SERIAL PRIMARY KEY,
          content TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        -- 설정 페이지 전용 메모장. 위 schedule_memos와는 완전히 분리된 목록이다.
        CREATE TABLE IF NOT EXISTS settings_memos (
          id SERIAL PRIMARY KEY,
          content TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        -- 회원별 "목표" 메모장. 관리자(PT 일지 화면)에서만 작성·수정·삭제할 수
        -- 있고, 회원 페이지에는 읽기 전용으로 노출된다.
        CREATE TABLE IF NOT EXISTS goal_memos (
          id SERIAL PRIMARY KEY,
          member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          content TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_goal_memos_member_id ON goal_memos(member_id);

        -- 매달/분기/매주/격주마다 반복되는 정기 일정(스터디, 독서 모임 등). cycle이
        -- 'monthly'면 매달, 'quarterly'면 3·6·9·12월에 발생하고, 'weekly'/
        -- 'biweekly'면 day_of_week(1=월~5=금) 요일에 발생한다. 'monthly'/
        -- 'quarterly'는 기본적으로 day_of_month(날짜)를 쓰지만, week_of_month가
        -- 채워져 있으면 대신 "그 달의 day_of_week 요일 중 week_of_month번째"
        -- (1~4, 5=마지막) 패턴으로 계산한다(예: 첫째주 수요일). 그렇게 계산된
        -- 날짜가 일요일이거나 공휴일이면 다음 평일로 미뤄지지만, 토요일은 정식
        -- 영업일이라 밀리지 않는다 — day_of_month 모드는 토요일도 포함해 주말이면
        -- 그대로 다음 평일로 미뤄진다(기존 동작 그대로).
        CREATE TABLE IF NOT EXISTS recurring_events (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          cycle TEXT NOT NULL DEFAULT 'monthly',
          day_of_month INTEGER NOT NULL DEFAULT 1,
          day_of_week SMALLINT,
          week_of_month SMALLINT,
          start_hour INTEGER NOT NULL,
          end_hour INTEGER NOT NULL,
          enabled BOOLEAN NOT NULL DEFAULT true,
          -- true면 스케줄표 시간 칸을 막는 "개인 일정" 대신, 그 날짜의 요일별
          -- 메모장(daily_schedule_memos)에 이름이 한 줄로만 적힌다.
          as_memo BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        INSERT INTO recurring_events (name, cycle, day_of_month, start_hour, end_hour)
          SELECT * FROM (VALUES
            ('스터디', 'monthly', 1, 12, 14),
            ('독서 모임', 'quarterly', 1, 12, 14)
          ) AS seed(name, cycle, day_of_month, start_hour, end_hour)
          WHERE NOT EXISTS (SELECT 1 FROM recurring_events);

        -- 관리자 화면 상단 "뒤로가기" 버튼의 실행취소(undo) 기능이 쓰는 로그.
        -- 각 행은 사용자가 실행한 저장/등록/삭제 동작 하나를 되돌리는 데 필요한
        -- 역연산(ops)을 통째로 담아, 여러 테이블에 걸친 동작(예: 신규 회원 등록 시
        -- 회원+패키지+계약서 동시 생성)도 한 번의 "뒤로가기"로 함께 되돌릴 수 있게 한다.
        CREATE TABLE IF NOT EXISTS undo_log (
          id SERIAL PRIMARY KEY,
          description TEXT NOT NULL,
          ops JSONB NOT NULL,
          undone BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        -- 관리자 로그인 세션이 실제로 열려있는 기기 목록. 로그인/하트비트 시
        -- device_id(브라우저에 오래 저장되는 랜덤 쿠키)로 upsert되고, 설정
        -- 페이지의 "최근 접속 기기"에서 목록 조회 및 원격 로그아웃(revoked_at)에 쓰인다.
        CREATE TABLE IF NOT EXISTS admin_devices (
          device_id TEXT PRIMARY KEY,
          device_label TEXT NOT NULL DEFAULT '기타 기기',
          app_version TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          revoked_at TIMESTAMPTZ
        );

        -- 관리자/급여 로그인 브루트포스 방어용 — IP(+scope)별 최근 실패 횟수와
        -- 잠금 만료 시각을 기록한다. scope를 나누는 이유는 관리자 공용
        -- 비밀번호 브루트포스와 급여 2차 비밀번호 브루트포스가 서로 다른
        -- 시도이기 때문이다(한쪽 실패가 다른 쪽 잠금에 영향을 주면 안 됨).
        CREATE TABLE IF NOT EXISTS login_attempts (
          ip TEXT NOT NULL,
          scope TEXT NOT NULL,
          failed_count INTEGER NOT NULL DEFAULT 0,
          first_failed_at TIMESTAMPTZ,
          locked_until TIMESTAMPTZ,
          PRIMARY KEY (ip, scope)
        );

        -- 토요일·공휴일 당직(그날 근무하는 코치) 지정. 두 날 모두 코치별
        -- 근무시간 대신 당직 코치 한 명만 9~15시로 근무하는 방식이라,
        -- 날짜별로 당직자를 기록한다. coach_id가 NULL이면 "이 날은 당직자
        -- 없음(휴무)"을 명시적으로 나타낸다. 같은 코치가 한 달에 몇 번
        -- 당직을 서는지는 막지 않는다 — 월 2회까지는 정직원 역할(수당
        -- 없음), 3회부터는 그날 수업 전체가 시간외수당 대상이 되도록
        -- 급여 계산(lib/payroll.ts)에서 자동으로 반영한다.
        CREATE TABLE IF NOT EXISTS duty_overrides (
          override_date TEXT PRIMARY KEY,
          coach_id INTEGER REFERENCES coaches(id) ON DELETE CASCADE
        );

        -- 코치별 휴가 기록(취업규칙 제6조 단축근무/휴무/연속 휴가/병가/생일휴가).
        -- 설정 페이지의 당직 캘린더에서 날짜를 골라 직접 기록하며, 스케줄표에
        -- 반영되어 회색으로 표시되지만 실제 예약을 막지는 않는다. direction/hours는
        -- leave_type이 'shortened'(단축근무)일 때만 쓰인다 — direction은
        -- 'late_start'(출근 지연)/'early_leave'(조기 퇴근), hours는 1~2시간.
        CREATE TABLE IF NOT EXISTS coach_leaves (
          id SERIAL PRIMARY KEY,
          coach_id INTEGER NOT NULL REFERENCES coaches(id) ON DELETE CASCADE,
          leave_date TEXT NOT NULL,
          leave_type TEXT NOT NULL,
          direction TEXT,
          hours SMALLINT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_coach_leaves_date ON coach_leaves(leave_date);

        -- 정직원의 블로그·인스타그램 홍보 콘텐츠 발행(격주 1회) 기록. 당직
        -- 캘린더에 휴가와 함께 표시해 한눈에 확인할 수 있게 한다.
        CREATE TABLE IF NOT EXISTS promo_posts (
          id SERIAL PRIMARY KEY,
          coach_id INTEGER NOT NULL REFERENCES coaches(id) ON DELETE CASCADE,
          post_date TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_promo_posts_date ON promo_posts(post_date);

        -- 급여 계산 결과 이력. coach_id는 나중에 코치가 삭제/개명되어도 당시 급여
        -- 명세를 그대로 보존할 수 있게 nullable로 두고, employee_name에 계산 당시
        -- 이름을 스냅샷으로 함께 저장한다. result에는 계산된 급여명세 전체(기본급/
        -- 식대/수업료/인센티브/공제/실지급액 등)를 JSON으로 통째로 저장해, 화면
        -- 구성이 바뀌어도 과거 이력 조회가 깨지지 않게 한다.
        CREATE TABLE IF NOT EXISTS payroll_records (
          id SERIAL PRIMARY KEY,
          coach_id INTEGER REFERENCES coaches(id) ON DELETE SET NULL,
          employee_name TEXT NOT NULL,
          year_month TEXT NOT NULL,
          employment_type TEXT NOT NULL DEFAULT 'regular',
          hired_at TEXT NOT NULL DEFAULT '',
          is_team_lead BOOLEAN NOT NULL DEFAULT false,
          session_count_1on1 NUMERIC NOT NULL DEFAULT 0,
          session_count_2on1 NUMERIC NOT NULL DEFAULT 0,
          referral_payment_amount INTEGER NOT NULL DEFAULT 0,
          referral_entries JSONB NOT NULL DEFAULT '[]'::jsonb,
          result JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_payroll_records_year_month ON payroll_records(year_month);
        CREATE INDEX IF NOT EXISTS idx_payroll_records_coach_id ON payroll_records(coach_id);
        -- 아래 유니크 인덱스를 걸기 전에, 이 제약이 생기기 전 자동 저장 없이도
        -- 같은 코치·같은 달로 여러 번 저장해 생긴 중복 행이 있다면 가장 최근
        -- (id가 가장 큰) 것만 남기고 지운다 — 유니크 인덱스 생성 자체가 기존
        -- 중복 데이터 때문에 실패하는 걸 막기 위함. 중복이 없으면 아무 일도
        -- 안 하므로 매번 다시 실행돼도 안전하다.
        DELETE FROM payroll_records a USING payroll_records b
          WHERE a.coach_id IS NOT NULL
            AND a.coach_id = b.coach_id
            AND a.year_month = b.year_month
            AND a.id < b.id;
        -- 등록된 코치(coach_id가 있는 경우)는 한 달에 명세서 하나만 있게 강제한다 —
        -- 급여 계산 화면의 자동 저장이 매달마다 새 행을 쌓는 대신 그 달 행을
        -- 덮어쓸 수 있게 하기 위함(savePayrollRecord의 ON CONFLICT 참고). 코치
        -- 등록 없이 직접 입력하는 경우(coach_id가 NULL)는 자동 저장 대상이 아니라
        -- 여러 번 저장해도 매번 새 이력으로 남아야 해서 이 제약에서 제외한다.
        CREATE UNIQUE INDEX IF NOT EXISTS idx_payroll_records_coach_month_unique
          ON payroll_records(coach_id, year_month) WHERE coach_id IS NOT NULL;
        -- 관리자가 '월별 이력'에서 금액을 직접 수정한 행인지 표시한다. true면
        -- savePayrollRecord의 자동 저장(ON CONFLICT)이 이 행을 덮어쓰지 않고
        -- 그대로 둔다 — 급여 계산 화면을 다시 열었다가 수동 교정이 자동 재계산
        -- 값으로 조용히 되돌아가는 걸 막기 위함.
        ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS is_manually_edited BOOLEAN NOT NULL DEFAULT false;

        -- 4대보험 요율/상한액 설정. 대표가 급여 계산 페이지(요율 설정 탭)에서
        -- 언제든 고칠 수 있는 단일 행(id=1로 고정) 설정값이다. 이 행이 없으면
        -- lib/payroll/config.ts의 DEFAULT_INSURANCE_RATES를 대신 쓴다
        -- (lib/payroll.ts의 getInsuranceRates 참고).
        CREATE TABLE IF NOT EXISTS insurance_settings (
          id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
          national_pension_rate NUMERIC NOT NULL,
          national_pension_cap INTEGER NOT NULL,
          health_insurance_rate NUMERIC NOT NULL,
          long_term_care_rate NUMERIC NOT NULL,
          employment_insurance_rate NUMERIC NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        -- 저수지(세금·예비비) 관리용 적립/차감 통합 히스토리. reserve_type은
        -- lib/constants.ts의 RESERVE_TYPE_OPTIONS 값(vat/severance/
        -- social_insurance/depreciation) 중 하나다(과거 기록에는 더 이상 쓰지
        -- 않는 refund_defense·withholding_tax·income_tax(종합소득세 예비비 폐지)
        -- 값도 남아있을 수 있다 — 삭제하지 않고 그대로 두되, 대시보드·정산
        -- 계산에서는 제외한다).
        -- 한 저수지의 "누적 잔액"은 이 표에 쌓인 deposit 합계에서 withdrawal
        -- 합계를 뺀 값이고, "당월 적립액"은 year_month가 해당 월인 deposit
        -- 합계다 — 별도 잔액 컬럼을 두지 않고 항상 이 표에서 계산해, 잔액이
        -- 실제 입출금 내역과 어긋날 수 없게 한다. source='monthly_settlement'인
        -- deposit 행은 가계부 화면을 열 때마다 자동으로 다시 계산되므로(멱등)
        -- 같은 reserve_type·year_month 조합이면 재계산 전에 지우고 다시 넣는다
        -- (lib/reserves.ts runMonthlySettlement). withdrawal은 대표가 실제로
        -- 세금을 납부하거나 비용을 지출했을 때 수동으로 기록한다.
        CREATE TABLE IF NOT EXISTS reserve_transactions (
          id SERIAL PRIMARY KEY,
          reserve_type TEXT NOT NULL,
          transaction_type TEXT NOT NULL, -- 'deposit' | 'withdrawal'
          amount INTEGER NOT NULL,
          year_month TEXT NOT NULL,
          memo TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'manual', -- 'monthly_settlement' | 'manual'
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_reserve_transactions_type ON reserve_transactions(reserve_type);
        CREATE INDEX IF NOT EXISTS idx_reserve_transactions_month ON reserve_transactions(year_month);

        -- PT 세션마다 남기는 운동 일지. 통증 척도·운동수행 능력은 그날 세션 전체에
        -- 대한 주관적 점수 하나씩(0~10)이고, exercises에는 그날 수행한 운동 목록
        -- (운동명·운동도구·무게/횟수/세트 그룹)을 JSON으로 저장한다. 평가 기록
        -- (assessments)은 정기적인 임상 재평가용이라 매 수업마다 채우기엔 무겁기
        -- 때문에, 가볍게 매번 남기는 이 용도로는 별도 테이블을 둔다. 같은 날짜에
        -- 여러 건이 있을 수 있고(빠른 점수 기록 + 상세 운동 기록을 따로 남기는
        -- 경우 등), 통증/수행능력 그래프에서 날짜별로 묶어 표시한다 — 평가 기록의
        -- 통증 척도 그래프와 같은 방식.
        CREATE TABLE IF NOT EXISTS pt_logs (
          id SERIAL PRIMARY KEY,
          member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          log_date TEXT NOT NULL,
          memo TEXT NOT NULL DEFAULT '',
          pain_scale INTEGER,
          performance_scale INTEGER,
          exercises JSONB NOT NULL DEFAULT '[]'::jsonb,
          inbody_weight NUMERIC,
          inbody_skeletal_muscle_mass NUMERIC,
          inbody_body_fat_mass NUMERIC,
          inbody_body_fat_percentage NUMERIC,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_pt_logs_member_id ON pt_logs(member_id);

        -- 회원이 스스로 기록하는 "개인 운동" — PT 일지와 형식은 같지만(exercises
        -- JSONB에 done 필드로 완료 여부까지 담음) 코치뿐 아니라 회원 본인도
        -- /my/[token] 화면에서 직접 추가·수정·삭제할 수 있다.
        CREATE TABLE IF NOT EXISTS personal_exercises (
          id SERIAL PRIMARY KEY,
          member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          log_date TEXT NOT NULL,
          memo TEXT NOT NULL DEFAULT '',
          exercises JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_personal_exercises_member_id ON personal_exercises(member_id);

        -- 코치별 근무시간(평일/토요일 각각 시작~종료 시각). 코치가 이 표에 행이
        -- 없으면 제한 없음(스튜디오 영업시간 전체가 근무시간)으로 취급해,
        -- 스케줄표에 회색 표시가 나타나지 않는다. 코치가 삭제되면 함께 삭제된다.
        CREATE TABLE IF NOT EXISTS coach_working_hours (
          coach_id INTEGER PRIMARY KEY REFERENCES coaches(id) ON DELETE CASCADE,
          weekday_start SMALLINT NOT NULL,
          weekday_end SMALLINT NOT NULL,
          saturday_start SMALLINT NOT NULL,
          saturday_end SMALLINT NOT NULL
        );

        INSERT INTO coaches (name) VALUES ('신종수')
        ON CONFLICT (name) DO NOTHING;
        `,
      )
      .then(() =>
        // 기존(프로덕션) 테이블에는 위 CREATE TABLE IF NOT EXISTS 가 적용되지 않으므로
        // 이미 배포된 스키마를 위해 컬럼 추가 마이그레이션을 별도로 실행한다.
        // 컬럼 추가(ALTER)와 공휴일 시드(INSERT)는 서로 의존하지 않으므로(둘 다 위
        // CREATE TABLE 블록에만 의존) 순차 대신 병렬로 실행해 콜드스타트 시
        // 왕복 횟수를 줄인다.
        Promise.all([
          getPool().query(
            `
            ALTER TABLE class_sessions ALTER COLUMN member_id DROP NOT NULL;
            ALTER TABLE class_sessions ADD COLUMN IF NOT EXISTS entry_type TEXT NOT NULL DEFAULT 'session';
            ALTER TABLE class_sessions ADD COLUMN IF NOT EXISTS pt_type TEXT NOT NULL DEFAULT '1:1';
            ALTER TABLE packages ADD COLUMN IF NOT EXISTS pt_type TEXT NOT NULL DEFAULT '1:1';
            ALTER TABLE reservations ADD COLUMN IF NOT EXISTS member_id INTEGER REFERENCES members(id);
            ALTER TABLE reservations ADD COLUMN IF NOT EXISTS class_session_id INTEGER REFERENCES class_sessions(id);
            ALTER TABLE members ADD COLUMN IF NOT EXISTS referrer TEXT NOT NULL DEFAULT '';
            ALTER TABLE members ADD COLUMN IF NOT EXISTS available_times TEXT NOT NULL DEFAULT '';
            ALTER TABLE members ADD COLUMN IF NOT EXISTS followup_status TEXT NOT NULL DEFAULT '대기';
            ALTER TABLE members ADD COLUMN IF NOT EXISTS followup_memo TEXT NOT NULL DEFAULT '';
            ALTER TABLE coaches ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
            ALTER TABLE coaches ADD COLUMN IF NOT EXISTS employment_type TEXT NOT NULL DEFAULT 'regular';
            ALTER TABLE coaches ADD COLUMN IF NOT EXISTS hired_at TEXT NOT NULL DEFAULT '';
            ALTER TABLE coaches ADD COLUMN IF NOT EXISTS is_team_lead BOOLEAN NOT NULL DEFAULT false;
            ALTER TABLE coaches ADD COLUMN IF NOT EXISTS birthday TEXT NOT NULL DEFAULT '';
            -- 대표가 급여 계산 페이지에서 직원별로 직접 신고한 4대보험 산정
            -- 기준(보수월액). NULL이면 당월 급여 기준으로 계산한다(기존 방식).
            ALTER TABLE coaches ADD COLUMN IF NOT EXISTS declared_monthly_compensation INTEGER;
            ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS referral_entries JSONB NOT NULL DEFAULT '[]'::jsonb;
          ALTER TABLE packages ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'card';
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS pain_triggers JSONB NOT NULL DEFAULT '[]'::jsonb;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS exercise_performance JSONB NOT NULL DEFAULT '[]'::jsonb;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS odi_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS ndi_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS quickdash_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS koos12_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS faam_adl_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE holidays ADD COLUMN IF NOT EXISTS closed BOOLEAN NOT NULL DEFAULT false;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS faam_sports_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS nprs_rest INTEGER;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS nprs_activity INTEGER;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS functional_test_pain_free JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS hop_test_lsi NUMERIC;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS cmj_lsi NUMERIC;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS hamstring_lsi NUMERIC;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS asymptomatic_loading_weeks NUMERIC;
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS startback_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS sleep_hours NUMERIC;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS pain_trigger_movements TEXT[] NOT NULL DEFAULT '{}';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS intake_name TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS age INTEGER;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS pain_movements JSONB NOT NULL DEFAULT '[]'::jsonb;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS visit_channel TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS visit_channel_referrer_name TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS visit_channel_other TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS exercise_purposes TEXT[] NOT NULL DEFAULT '{}';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS exercise_purpose_other TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS startback_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS odi_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS ndi_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS quickdash_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS koos12_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS faam_adl_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS faam_sports_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE reservations DROP CONSTRAINT IF EXISTS reservations_member_id_fkey;
            ALTER TABLE reservations ADD CONSTRAINT reservations_member_id_fkey
              FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL;
            ALTER TABLE reservations DROP CONSTRAINT IF EXISTS reservations_class_session_id_fkey;
            ALTER TABLE reservations ADD CONSTRAINT reservations_class_session_id_fkey
              FOREIGN KEY (class_session_id) REFERENCES class_sessions(id) ON DELETE SET NULL;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS body_diagram_front TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS body_diagram_back TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS body_diagram_left TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS body_diagram_right TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS body_diagram_feet TEXT NOT NULL DEFAULT '';
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS body_diagram_hands TEXT NOT NULL DEFAULT '';
            ALTER TABLE members ADD COLUMN IF NOT EXISTS improvement_direction TEXT NOT NULL DEFAULT '';
            ALTER TABLE members ADD COLUMN IF NOT EXISTS followup_updated_at TIMESTAMPTZ;
            ALTER TABLE contracts ADD COLUMN IF NOT EXISTS visit_channel_other TEXT NOT NULL DEFAULT '';
            ALTER TABLE pt_logs ADD COLUMN IF NOT EXISTS memo TEXT NOT NULL DEFAULT '';
            ALTER TABLE contracts ADD COLUMN IF NOT EXISTS companion_name TEXT NOT NULL DEFAULT '';
            ALTER TABLE contracts ADD COLUMN IF NOT EXISTS companion_phone TEXT NOT NULL DEFAULT '';
            ALTER TABLE contracts ADD COLUMN IF NOT EXISTS companion_rrn_front_encrypted TEXT NOT NULL DEFAULT '';
            ALTER TABLE contracts ADD COLUMN IF NOT EXISTS companion_address TEXT NOT NULL DEFAULT '';
            ALTER TABLE contracts ADD COLUMN IF NOT EXISTS companion_privacy_consent BOOLEAN NOT NULL DEFAULT false;

            -- 회원을 삭제해도 PT 예약 내역(class_sessions)·결제 내역(packages)은 정산·
            -- 매출 기록으로 남겨야 해서, member_id를 지우는 대신 NULL로 남기도록 바꾼다
            -- (예약자를 알 수 없는 사전예약(reservations)에 이미 쓰던 것과 같은 방식).
            ALTER TABLE packages ALTER COLUMN member_id DROP NOT NULL;
            ALTER TABLE packages DROP CONSTRAINT IF EXISTS packages_member_id_fkey;
            ALTER TABLE packages ADD CONSTRAINT packages_member_id_fkey
              FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL;
            ALTER TABLE class_sessions DROP CONSTRAINT IF EXISTS class_sessions_member_id_fkey;
            ALTER TABLE class_sessions ADD CONSTRAINT class_sessions_member_id_fkey
              FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL;

            -- "수업 완료" 상태 개념을 없애고 취소되지 않은 수업은 모두 "예약"으로 단순화했다
            -- (SCHEMA_VERSION 2). 기존에 자동/수동으로 'completed'가 된 기록을 'reserved'로
            -- 되돌려, 더 이상 쓰지 않는 상태값이 화면에 남아있지 않게 한다.
            UPDATE class_sessions SET status = 'reserved' WHERE status = 'completed';

            -- class_sessions/packages는 매일 계속 쌓이는 테이블인데 PK 외 인덱스가 전혀 없어서,
            -- 데이터가 늘어날수록 스케줄표·대시보드·재등록 관리의 거의 모든 조회가 매번 전체
            -- 테이블을 훑는 시퀀셜 스캔이 되어 갈수록 느려졌다(체감상 "버퍼링"). 실제 조회 조건
            -- (member_id 조인, 날짜 범위, LEFT(session_date,7)/to_char(purchased_at,'YYYY-MM')
            -- 월 집계)에 맞춰 인덱스를 추가한다.
            CREATE INDEX IF NOT EXISTS idx_class_sessions_member_id ON class_sessions(member_id);
            CREATE INDEX IF NOT EXISTS idx_class_sessions_session_date ON class_sessions(session_date);
            CREATE INDEX IF NOT EXISTS idx_class_sessions_month ON class_sessions((LEFT(session_date, 7)));
            CREATE INDEX IF NOT EXISTS idx_packages_member_id ON packages(member_id);
            CREATE INDEX IF NOT EXISTS idx_packages_purchased_at ON packages(purchased_at);
            CREATE INDEX IF NOT EXISTS idx_assessments_member_id ON assessments(member_id);
            CREATE INDEX IF NOT EXISTS idx_contracts_member_id ON contracts(member_id);
            CREATE INDEX IF NOT EXISTS idx_undo_log_pending ON undo_log(created_at DESC) WHERE undone = false;

            -- 회원을 삭제해도 이전 신규/재등록 월별 통계·이탈 처리 이력이 사라지지
            -- 않도록, members 행 자체는 지우지 않고 deleted_at만 남기는 소프트
            -- 삭제로 바꾼다(packages/class_sessions가 가리키는 member_id도 계속
            -- 유효하게 유지된다). 목록·조회 쪽에서는 deleted_at IS NULL로 걸러
            -- 화면에서는 기존과 똑같이 사라진 것처럼 보이게 한다.
            ALTER TABLE members ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
            CREATE INDEX IF NOT EXISTS idx_members_deleted_at ON members(deleted_at) WHERE deleted_at IS NOT NULL;

            -- 근무시간 설정을 "평일 전체 공통"에서 월~금 요일별 개별 설정으로 바꾼다.
            -- 배열 인덱스 0~4 = 월~금(앱 전체에서 쓰는 0=월 관례와 동일). 기존
            -- weekday_start/weekday_end 값은 5개 요일에 그대로 복제해 넣어 마이그레이션
            -- 전 설정을 잃지 않게 한다. 옛 컬럼은 더 이상 쓰지 않지만 남겨둔다.
            ALTER TABLE coach_working_hours ADD COLUMN IF NOT EXISTS weekday_starts SMALLINT[];
            ALTER TABLE coach_working_hours ADD COLUMN IF NOT EXISTS weekday_ends SMALLINT[];
            UPDATE coach_working_hours SET weekday_starts = ARRAY[weekday_start, weekday_start, weekday_start, weekday_start, weekday_start]
              WHERE weekday_starts IS NULL;
            UPDATE coach_working_hours SET weekday_ends = ARRAY[weekday_end, weekday_end, weekday_end, weekday_end, weekday_end]
              WHERE weekday_ends IS NULL;
            ALTER TABLE coach_working_hours ALTER COLUMN weekday_starts SET NOT NULL;
            ALTER TABLE coach_working_hours ALTER COLUMN weekday_ends SET NOT NULL;

            -- 상담 단계(초진 문진표·평가지 작성)에서 자동으로 만들어지는 회원 행은
            -- 아직 결제 전이라 회원 관리 목록에 노출하지 않는다. 같은 연락처로 실제
            -- 신규 등록(패키지 결제)이 이뤄지면 is_lead를 false로 승격해 그동안 쌓인
            -- 문진표·평가지 기록이 그대로 이어붙은 채 목록에 나타난다.
            ALTER TABLE members ADD COLUMN IF NOT EXISTS is_lead BOOLEAN NOT NULL DEFAULT false;

            -- 스케줄은 시(hour) 단위 칸으로 나뉘어 있지만, 실제 수업이 정시가 아니라
            -- 그 시간대 안의 몇 분에 시작하는 경우가 있어 표시·기록용으로 분을 둔다.
            -- 칸 자체는 여전히 시 단위라 같은 시간대에 분만 다른 세션을 여러 개 만들 수는 없다.
            ALTER TABLE class_sessions ADD COLUMN IF NOT EXISTS session_minute SMALLINT NOT NULL DEFAULT 0;

            -- 대시보드·재등록 관리 통계 쿼리들이 원래 to_char(컬럼, 'YYYY-MM') = $1로
            -- 월을 걸렀는데, timestamptz에 대한 to_char/timezone 변환 함수는
            -- STABLE이라(세션 TimeZone에 따라 결과가 달라질 수 있어서) 표현식
            -- 인덱스에 쓸 수 없다(IMMUTABLE만 허용) — 아래 컬럼들도 실제로
            -- CREATE INDEX 시도 시 "functions in index expression must be
            -- marked IMMUTABLE" 에러가 난다. 그래서 인덱스 대신 해당 쿼리들을
            -- 원본 timestamptz 컬럼에 대한 범위 비교(>= / <)로 바꾸고(별도 커밋),
            -- 그 범위 비교가 인덱스를 탈 수 있도록 아래 일반 인덱스만 추가한다.
            CREATE INDEX IF NOT EXISTS idx_packages_member_purchased ON packages(member_id, purchased_at);
            CREATE INDEX IF NOT EXISTS idx_members_followup_updated_at ON members(followup_updated_at)
              WHERE followup_updated_at IS NOT NULL;
            CREATE INDEX IF NOT EXISTS idx_intake_questionnaires_created_at ON intake_questionnaires(created_at);

            -- 2:1 PT(둘이 함께 수업받는 회원 두 명)를 서로 짝지어둔다. 각자 별도
            -- 회원 행·PT 일지를 갖되, 한쪽에 새 PT 일지를 작성하면 같은 내용을
            -- 짝에게도 복사해 각자 페이지에서 확인·수정할 수 있게 한다. 짝 관계는
            -- 항상 서로를 가리키도록 애플리케이션 코드(setDuoPartner)가 유지한다.
            ALTER TABLE members ADD COLUMN IF NOT EXISTS duo_partner_id INTEGER REFERENCES members(id) ON DELETE SET NULL;

            -- 단축근무(leave_type='shortened')일 때 출근을 늦출지/퇴근을 당길지와
            -- 몇 시간(1~2)인지를 함께 기록한다.
            ALTER TABLE coach_leaves ADD COLUMN IF NOT EXISTS direction TEXT;
            ALTER TABLE coach_leaves ADD COLUMN IF NOT EXISTS hours SMALLINT;

            -- 퇴사 처리(active=false) 시점을 기록해, 한 달이 지나도 재직으로
            -- 전환하지 않으면 설정 페이지의 코치 관리 목록에서 이름을 숨긴다
            -- (급여·스케줄 등 과거 기록 자체는 그대로 남는다).
            ALTER TABLE coaches ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ;

            -- "가능한 요일·시간" 그리드에서 고른 칸을 "weekday-hour"(예: 2-13)
            -- 형태로 그대로 저장한다. available_times(읽기용 요약 텍스트)와
            -- 별도로 둬서, 고정 회원 시간표에서 "이 시간대에 가능한 다른 회원"을
            -- 정확히 찾아낼 수 있게 한다(텍스트 요약은 범위 표기라 되짚어
            -- 파싱하기 어려움).
            ALTER TABLE members ADD COLUMN IF NOT EXISTS available_slots TEXT[] NOT NULL DEFAULT '{}';

            -- 고정 회원 시간표의 각 배정을 "고정"(그 시간에 반드시 오는, 다른 시간으로
            -- 옮길 수 없는 확정 배정)과 "다른 가능한 시간"(가능한 후보 시간 — 여러 칸에
            -- 동시에 걸쳐 있을 수 있고, 서로 겹쳐도 충돌로 취급하지 않음)으로 구분한다.
            -- 기존 배정은 전부 확정 배정이었으므로 기본값을 'fixed'로 둔다.
            ALTER TABLE fixed_slots ADD COLUMN IF NOT EXISTS slot_type TEXT NOT NULL DEFAULT 'fixed';

            -- 기능적 움직임 검사에 "밸런스(한 발 서기)"와 "YBT"를 추가하면서 생긴
            -- 메모 컬럼. 기존 5개 검사(core/squat/overheadSquat/pushup/hipHinge)와
            -- 똑같이 검사별로 독립된 TEXT 컬럼을 쓴다.
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS balance_note TEXT NOT NULL DEFAULT '';
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS ybt_note TEXT NOT NULL DEFAULT '';

            -- "기능적 움직임 검사"에 미리 정의된 5+2개 항목 외에, 트레이너가 그때그때
            -- 필요에 따라 임의의 검사를 추가로 기록할 수 있게 한다(제목+관찰 소견
            -- 자유 입력, 여러 개 가능). 미리 정의된 항목과 달리 전용 컬럼을 두지 않고
            -- 배열 하나로 둔다 — 개수가 고정돼 있지 않기 때문이다.
            ALTER TABLE assessments ADD COLUMN IF NOT EXISTS custom_functional_tests JSONB NOT NULL DEFAULT '[]'::jsonb;

            -- (더 이상 쓰이지 않음 — 종합소득세 예비비 폐지로 관련 화면·계산
            -- 로직을 모두 지웠다. 아래 두 테이블은 과거에 입력해둔 설정값을
            -- 보존만 하려고 남겨뒀고, 고정비 목록(fixed_costs)으로 한 번 옮긴
            -- 뒤로는 어떤 코드도 읽거나 쓰지 않는다.)
            CREATE TABLE IF NOT EXISTS income_tax_settings (
              id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
              monthly_rent INTEGER NOT NULL,
              monthly_utilities INTEGER NOT NULL,
              monthly_supplies INTEGER NOT NULL,
              monthly_marketing INTEGER NOT NULL,
              card_fee_rate NUMERIC NOT NULL,
              monthly_income_deduction INTEGER NOT NULL,
              updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS income_tax_overrides (
              year_month TEXT PRIMARY KEY,
              taxable_income INTEGER NOT NULL,
              updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );

            -- 주간 스케줄표에서 날짜 칸 바로 아래에 쓰는 날짜별 메모 한 줄.
            -- 이 표가 생기기 전까지 쓰던 날짜 무관 공용 메모장(schedule_memos)은
            -- 더 이상 화면에서 쓰지 않지만, 과거 기록 보존을 위해 테이블은
            -- 지우지 않고 남겨둔다.
            CREATE TABLE IF NOT EXISTS daily_schedule_memos (
              date TEXT PRIMARY KEY,
              content TEXT NOT NULL,
              updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );

            -- PT 수업 전날 리마인드 문자를 보냈는지 기록 — 매일 도는 크론이 같은
            -- 수업에 중복으로 문자를 보내지 않도록 막는다. NULL이면 아직 안 보냄.
            ALTER TABLE class_sessions ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;

            -- PT 일지에 인바디(체성분) 측정값을 함께 남길 수 있게 한다. 체중·
            -- 골격근량·체지방량·체지방률 네 가지만 받아 운동 수행능력 그래프와
            -- 같은 방식으로 날짜별 추이 그래프를 그린다.
            ALTER TABLE pt_logs ADD COLUMN IF NOT EXISTS inbody_weight NUMERIC;
            ALTER TABLE pt_logs ADD COLUMN IF NOT EXISTS inbody_skeletal_muscle_mass NUMERIC;
            ALTER TABLE pt_logs ADD COLUMN IF NOT EXISTS inbody_body_fat_mass NUMERIC;
            ALTER TABLE pt_logs ADD COLUMN IF NOT EXISTS inbody_body_fat_percentage NUMERIC;

            -- 정기 일정에 "매주"/"격주" 주기를 추가하면서, 그 경우에 쓸 요일(월=1~
            -- 금=5)을 저장할 컬럼이 필요해졌다. 매달/분기 일정은 계속 day_of_month를 쓴다.
            ALTER TABLE recurring_events ADD COLUMN IF NOT EXISTS day_of_week SMALLINT;

            -- PT 일지 화면의 "나아지는 방향(DP)"처럼, 회원마다 하나씩 최신 내용만
            -- 저장하는 상담 내용 메모.
            ALTER TABLE members ADD COLUMN IF NOT EXISTS consultation_note TEXT NOT NULL DEFAULT '';

            -- 정기 일정을 스케줄표 시간 칸(개인 일정) 대신 요일별 메모장에만
            -- 표시할지 고르는 옵션.
            ALTER TABLE recurring_events ADD COLUMN IF NOT EXISTS as_memo BOOLEAN NOT NULL DEFAULT false;

            -- "자는 자세"를 중복 선택할 수 있게 바꾸면서 생긴 컬럼. 기존
            -- sleep_position(단일 값) 컬럼은 과거 기록 보존을 위해 남겨두고,
            -- 이미 값이 있던 행은 그 값을 배열의 첫 항목으로 그대로 옮겨온다.
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS sleep_positions JSONB NOT NULL DEFAULT '[]'::jsonb;
            UPDATE intake_questionnaires SET sleep_positions = to_jsonb(ARRAY[sleep_position])
              WHERE sleep_position <> '' AND sleep_positions = '[]'::jsonb;

            -- 정기 일정의 매달/분기 주기에도 "N째주 요일"(예: 첫째주 수요일) 패턴을
            -- 쓸 수 있게 한다. NULL이면 기존처럼 day_of_month(날짜)를 쓰고, 1~4면
            -- 그 달의 day_of_week 요일 중 N번째, 5면 마지막 occurrence를 쓴다.
            ALTER TABLE recurring_events ADD COLUMN IF NOT EXISTS week_of_month SMALLINT;

            -- 정기 일정이 자동으로 채워 넣은 메모 칸(예: "청소")을 관리자가 특정
            -- 날짜·코치에서만 삭제했을 때, ensureRecurringEventSessions가 다음
            -- 실행에서 그 자리를 다시 채우지 않도록 "건너뛸 발생"을 기록한다.
            -- 정기 일정 자체는 그대로 켜져 있어 다른 날짜·다른 코치의 발생에는
            -- 영향이 없다.
            CREATE TABLE IF NOT EXISTS recurring_event_skips (
              id SERIAL PRIMARY KEY,
              event_id INTEGER NOT NULL REFERENCES recurring_events(id) ON DELETE CASCADE,
              occurrence_date TEXT NOT NULL,
              coach_id INTEGER NOT NULL REFERENCES coaches(id) ON DELETE CASCADE,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
              UNIQUE (event_id, occurrence_date, coach_id)
            );

            -- 위 recurring_event_skips와 같은 목적이지만, as_memo=true인 정기
            -- 일정(날짜별 메모장에 줄 하나만 추가하는 유형, 예: "러닝머신 기름칠")
            -- 용이다. 이 유형은 코치별이 아니라 날짜 하나에 줄 하나로 공유되는
            -- 항목이라 coach_id가 없다 — 관리자가 그 줄을 메모에서 완전히
            -- 지우면(체크만 해제하는 것과 달리) 여기에 기록해, 다음
            -- ensureRecurringEventSessions 실행에서 그 날짜에 다시 채워 넣지
            -- 않게 한다.
            CREATE TABLE IF NOT EXISTS recurring_memo_skips (
              id SERIAL PRIMARY KEY,
              event_id INTEGER NOT NULL REFERENCES recurring_events(id) ON DELETE CASCADE,
              occurrence_date TEXT NOT NULL,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
              UNIQUE (event_id, occurrence_date)
            );

            -- 설정 화면에서 대표가 직접 고칠 수 있는 문자 발송 문구(PT 전/상담
            -- 전 리마인드, 상담 등록 직후 확인 문자). key는 lib/sms-templates.ts의
            -- SmsTemplateKey 값과 맞춘다. 행이 없는 key는 그 파일의 기본 문구를
            -- 그대로 쓴다(lib/sms-templates-store.ts의 getSmsTemplates 참고).
            CREATE TABLE IF NOT EXISTS sms_templates (
              key TEXT PRIMARY KEY,
              body TEXT NOT NULL,
              updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );

            -- 소개 결제 내역을 코치별로 영구 보관한다(특정 급여 월에 종속되지
            -- 않음). 급여 계산 화면에서 입력해 추가하면 여기 남고, 관리자가
            -- 명시적으로 삭제하기 전까지는 다음 달 급여를 계산할 때도 계속
            -- 같은 항목이 인센티브(결제 금액의 5%) 산정에 반영된다.
            -- payroll_records.referral_entries는 저장 시점의 스냅샷일 뿐이고,
            -- 이 표가 "현재 살아있는" 목록의 원본이다.
            CREATE TABLE IF NOT EXISTS coach_referral_entries (
              id SERIAL PRIMARY KEY,
              coach_id INTEGER NOT NULL REFERENCES coaches(id) ON DELETE CASCADE,
              note TEXT NOT NULL DEFAULT '',
              amount INTEGER NOT NULL DEFAULT 0,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS idx_coach_referral_entries_coach_id ON coach_referral_entries(coach_id);

            -- deactivated_at 컬럼(SCHEMA_VERSION 추가분, 위 참고)이 생기기
            -- 전에 이미 퇴사 처리돼 있던 코치는 그 컬럼이 계속 NULL이라,
            -- "퇴사 처리 후 한 달 지나면 설정 화면 목록에서 숨김" 로직이
            -- (deactivated_at이 없으면 안 숨기도록 짜여 있어서, members-view의
            -- visibleCoaches 필터 참고) 영영 적용되지 않는 문제가 있었다.
            -- undo_log에서 그 코치를 "재직 → 퇴사"로 바꾼 가장 최근 기록을
            -- 찾아 그 시각으로 채우고, 로그가 없으면(오래돼 지워졌거나 이
            -- 기능이 생기기 한참 전 데이터) 이미 30일은 지났다고 보고
            -- 31일 전으로 채워 바로 숨겨지게 한다.
            UPDATE coaches c
            SET deactivated_at = COALESCE(
              (
                SELECT u.created_at
                FROM undo_log u, jsonb_array_elements(u.ops) AS op
                WHERE u.description = c.name || ' 코치 정보 수정'
                  AND (op->>'table') = 'coaches'
                  AND (op->>'id')::int = c.id
                  AND (op->'data' ? 'active')
                  AND (op->'data'->>'active')::boolean = true
                ORDER BY u.created_at DESC
                LIMIT 1
              ),
              now() - interval '31 days'
            )
            WHERE c.active = false AND c.deactivated_at IS NULL;

            -- 월 의무수업 횟수를 근속기간별로 차등 적용하면서(제9조 기준),
            -- 특정 코치만 예외적으로 근속기간과 무관하게 고정 횟수를 쓸 수
            -- 있게 하는 컬럼. 장동진 코치는 계속 60타임으로 고정하기로 해,
            -- 이 컬럼이 생기는 시점에 바로 값을 넣어둔다(그 외 코치는 NULL로
            -- 남아 기존처럼 근속기간 기준 자동 계산을 그대로 탄다).
            ALTER TABLE coaches ADD COLUMN IF NOT EXISTS mandatory_sessions_override INTEGER;
            UPDATE coaches SET mandatory_sessions_override = 60 WHERE name = '장동진';

            -- 초진 문진표에서도 PT 일지와 같은 네 가지 인바디(체성분) 값을
            -- 기록할 수 있게 한다(초진 시점의 기준값). 별도 컬럼으로 두고
            -- PT 일지 인바디 그래프(pt_logs 기반)에는 합치지 않는다.
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS inbody_weight NUMERIC;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS inbody_skeletal_muscle_mass NUMERIC;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS inbody_body_fat_mass NUMERIC;
            ALTER TABLE intake_questionnaires ADD COLUMN IF NOT EXISTS inbody_body_fat_percentage NUMERIC;

            -- 식단 플래너(/diet). 기존 PT 회원(members)과는 별개로 관리한다 —
            -- 식단만 받는 회원도 있어서. 회원 정보(키·체중·식사 시간·알레르기 등)는
            -- 항목이 자주 늘어나므로 JSONB 하나에 통째로 저장한다(lib/diet/types.ts의
            -- DietProfile). 생성된 식단도 그 시점 스냅샷으로 JSONB에 보관한다.
            CREATE TABLE IF NOT EXISTS diet_clients (
              id SERIAL PRIMARY KEY,
              name TEXT NOT NULL,
              profile JSONB NOT NULL,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
              updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS diet_plans (
              id SERIAL PRIMARY KEY,
              client_id INTEGER NOT NULL REFERENCES diet_clients(id) ON DELETE CASCADE,
              plan JSONB NOT NULL,
              note TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS idx_diet_plans_client_id ON diet_plans(client_id);

            -- 결혼 준비 공유 사이트(/wedding). 초대받은 사람만 로그인할 수 있는
            -- 독립된 공간이라 관리자/회원 테이블과 완전히 분리한다. 날짜는 pg DATE의
            -- 타임존 변환 문제를 피하려고 'YYYY-MM-DD'/'YYYY-MM' 문자열로 저장한다.
            -- owner_id가 NULL이면 "우리"(공동) 항목이다.
            CREATE TABLE IF NOT EXISTS wedding_members (
              id SERIAL PRIMARY KEY,
              name TEXT NOT NULL,
              name_key TEXT NOT NULL UNIQUE,
              password_hash TEXT NOT NULL,
              color TEXT NOT NULL,
              is_owner BOOLEAN NOT NULL DEFAULT false,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS wedding_invites (
              token TEXT PRIMARY KEY,
              created_by INTEGER REFERENCES wedding_members(id) ON DELETE CASCADE,
              expires_at TIMESTAMPTZ NOT NULL,
              used_by INTEGER REFERENCES wedding_members(id) ON DELETE SET NULL,
              used_at TIMESTAMPTZ,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS wedding_settings (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS wedding_events (
              id SERIAL PRIMARY KEY,
              title TEXT NOT NULL,
              owner_id INTEGER REFERENCES wedding_members(id) ON DELETE SET NULL,
              all_day BOOLEAN NOT NULL DEFAULT false,
              start_date TEXT NOT NULL,
              start_time TEXT,
              end_date TEXT NOT NULL,
              end_time TEXT,
              repeat TEXT NOT NULL DEFAULT 'none',
              color TEXT,
              memo TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS wedding_ddays (
              id SERIAL PRIMARY KEY,
              title TEXT NOT NULL,
              date TEXT NOT NULL,
              emoji TEXT NOT NULL DEFAULT '',
              color TEXT NOT NULL DEFAULT '#ffb547',
              pinned BOOLEAN NOT NULL DEFAULT false,
              yearly BOOLEAN NOT NULL DEFAULT false,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS wedding_incomes (
              id SERIAL PRIMARY KEY,
              member_id INTEGER NOT NULL REFERENCES wedding_members(id) ON DELETE CASCADE,
              month TEXT NOT NULL,
              label TEXT NOT NULL DEFAULT '월급',
              amount BIGINT NOT NULL DEFAULT 0,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS idx_wedding_incomes_month ON wedding_incomes(month);
            CREATE TABLE IF NOT EXISTS wedding_fixed_costs (
              id SERIAL PRIMARY KEY,
              owner_id INTEGER REFERENCES wedding_members(id) ON DELETE SET NULL,
              name TEXT NOT NULL,
              category TEXT NOT NULL DEFAULT '기타',
              amount BIGINT NOT NULL DEFAULT 0,
              pay_day INTEGER,
              active BOOLEAN NOT NULL DEFAULT true,
              memo TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS wedding_expenses (
              id SERIAL PRIMARY KEY,
              spent_on TEXT NOT NULL,
              owner_id INTEGER REFERENCES wedding_members(id) ON DELETE SET NULL,
              category TEXT NOT NULL DEFAULT '기타',
              amount BIGINT NOT NULL DEFAULT 0,
              memo TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS idx_wedding_expenses_spent_on ON wedding_expenses(spent_on);
            CREATE TABLE IF NOT EXISTS wedding_budget_items (
              id SERIAL PRIMARY KEY,
              category TEXT NOT NULL DEFAULT '기타',
              item TEXT NOT NULL,
              budget BIGINT NOT NULL DEFAULT 0,
              actual BIGINT NOT NULL DEFAULT 0,
              paid BOOLEAN NOT NULL DEFAULT false,
              due_date TEXT,
              memo TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            -- 비밀번호 없이 링크만으로 들어오는 방식. member_id가 있는 초대는 새
            -- 가입이 아니라 "그 구성원으로 바로 로그인"하는 1회용 로그인 링크다
            -- (새 기기에서 들어오거나 쿠키가 지워졌을 때).
            ALTER TABLE wedding_invites ADD COLUMN IF NOT EXISTS member_id INTEGER REFERENCES wedding_members(id) ON DELETE CASCADE;
            -- 투자·적금 납입 기록(kind: 'invest' | 'saving'). 지출과 따로 모아
            -- 가계부 요약/연간 보기/비율 그래프에서 별도 항목으로 보여준다.
            CREATE TABLE IF NOT EXISTS wedding_savings (
              id SERIAL PRIMARY KEY,
              spent_on TEXT NOT NULL,
              owner_id INTEGER REFERENCES wedding_members(id) ON DELETE SET NULL,
              kind TEXT NOT NULL DEFAULT 'saving',
              name TEXT NOT NULL,
              amount BIGINT NOT NULL DEFAULT 0,
              memo TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS idx_wedding_savings_spent_on ON wedding_savings(spent_on);
            -- 고정비가 어느 달부터 나갔는지(YYYY-MM). NULL이면 처음부터 계속 반영.
            -- 연간 보기에서 등록 전 달까지 고정비가 잡히지 않게 하려고 둔다.
            ALTER TABLE wedding_fixed_costs ADD COLUMN IF NOT EXISTS start_month TEXT;
            -- 휴대폰 푸시 알림(웹 푸시). 기기(브라우저)마다 구독 하나. 구성원별로
            -- 디데이/일정/상대방 기록 알림을 켜고 끌 수 있다. wedding_push_log는
            -- 매일 아침 알림이 크론 중복 호출로 두 번 가지 않게 막는 용도.
            CREATE TABLE IF NOT EXISTS wedding_push_subs (
              endpoint TEXT PRIMARY KEY,
              member_id INTEGER NOT NULL REFERENCES wedding_members(id) ON DELETE CASCADE,
              p256dh TEXT NOT NULL,
              auth TEXT NOT NULL,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            ALTER TABLE wedding_members ADD COLUMN IF NOT EXISTS notify_dday BOOLEAN NOT NULL DEFAULT true;
            ALTER TABLE wedding_members ADD COLUMN IF NOT EXISTS notify_event BOOLEAN NOT NULL DEFAULT true;
            ALTER TABLE wedding_members ADD COLUMN IF NOT EXISTS notify_activity BOOLEAN NOT NULL DEFAULT true;
            CREATE TABLE IF NOT EXISTS wedding_push_log (
              key TEXT PRIMARY KEY,
              sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            -- 여행 계획: 여행(기간) → 일자별 일정 + 준비물 체크리스트. 여행을 지우면 함께 지워진다.
            CREATE TABLE IF NOT EXISTS wedding_trips (
              id SERIAL PRIMARY KEY,
              title TEXT NOT NULL,
              destination TEXT NOT NULL DEFAULT '',
              start_date TEXT NOT NULL,
              end_date TEXT NOT NULL,
              memo TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS wedding_trip_plans (
              id SERIAL PRIMARY KEY,
              trip_id INTEGER NOT NULL REFERENCES wedding_trips(id) ON DELETE CASCADE,
              day TEXT NOT NULL,
              time TEXT,
              title TEXT NOT NULL,
              place TEXT NOT NULL DEFAULT '',
              memo TEXT NOT NULL DEFAULT ''
            );
            CREATE INDEX IF NOT EXISTS wedding_trip_plans_trip_idx ON wedding_trip_plans (trip_id);
            CREATE TABLE IF NOT EXISTS wedding_trip_items (
              id SERIAL PRIMARY KEY,
              trip_id INTEGER NOT NULL REFERENCES wedding_trips(id) ON DELETE CASCADE,
              name TEXT NOT NULL,
              owner_id INTEGER REFERENCES wedding_members(id) ON DELETE SET NULL,
              checked BOOLEAN NOT NULL DEFAULT false
            );
            CREATE INDEX IF NOT EXISTS wedding_trip_items_trip_idx ON wedding_trip_items (trip_id);
            -- 투자·적금 반복(매주/매달/매년). spent_on이 첫 회차, repeat_end(선택)까지 자동으로 이어진다.
            ALTER TABLE wedding_savings ADD COLUMN IF NOT EXISTS repeat TEXT NOT NULL DEFAULT 'none';
            ALTER TABLE wedding_savings ADD COLUMN IF NOT EXISTS repeat_end TEXT;
            -- 할일(날짜 하루짜리 체크 항목)과 습관(요일마다 반복, 날짜별 체크 기록).
            -- widget_token은 아이폰 잠금화면 위젯(Scriptable)이 로그인 없이 그 사람의
            -- 오늘 할일·습관만 읽어가는 개인 비밀 주소용이다.
            CREATE TABLE IF NOT EXISTS wedding_todos (
              id SERIAL PRIMARY KEY,
              owner_id INTEGER REFERENCES wedding_members(id) ON DELETE SET NULL,
              title TEXT NOT NULL,
              date TEXT NOT NULL,
              done BOOLEAN NOT NULL DEFAULT false,
              color TEXT,
              memo TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS wedding_todos_date_idx ON wedding_todos (date);
            CREATE TABLE IF NOT EXISTS wedding_habits (
              id SERIAL PRIMARY KEY,
              owner_id INTEGER REFERENCES wedding_members(id) ON DELETE SET NULL,
              title TEXT NOT NULL,
              weekdays TEXT NOT NULL DEFAULT '0123456',
              start_date TEXT NOT NULL,
              end_date TEXT,
              color TEXT,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS wedding_habit_checks (
              habit_id INTEGER NOT NULL REFERENCES wedding_habits(id) ON DELETE CASCADE,
              date TEXT NOT NULL,
              PRIMARY KEY (habit_id, date)
            );
            ALTER TABLE wedding_members ADD COLUMN IF NOT EXISTS widget_token TEXT UNIQUE;
            -- 못 한 할일은 다음 날로 미뤄진다. first_date는 처음 정했던 날짜(미뤄진 적 없으면 NULL).
            ALTER TABLE wedding_todos ADD COLUMN IF NOT EXISTS first_date TEXT;
            -- 비밀 할일: 만든 사람에게만 보인다(서프라이즈 준비용). 상대에게 알림도 안 간다.
            ALTER TABLE wedding_todos ADD COLUMN IF NOT EXISTS secret BOOLEAN NOT NULL DEFAULT false;
            -- 갚을 돈(상환): 빌린 돈(원금)과 입금 기록. 남은 금액 = 원금 - 입금 합계.
            CREATE TABLE IF NOT EXISTS wedding_debts (
              id SERIAL PRIMARY KEY,
              title TEXT NOT NULL,
              lender TEXT NOT NULL DEFAULT '',
              owner_id INTEGER REFERENCES wedding_members(id) ON DELETE SET NULL,
              principal BIGINT NOT NULL,
              memo TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS wedding_debt_payments (
              id SERIAL PRIMARY KEY,
              debt_id INTEGER NOT NULL REFERENCES wedding_debts(id) ON DELETE CASCADE,
              paid_on TEXT NOT NULL,
              amount BIGINT NOT NULL,
              memo TEXT NOT NULL DEFAULT ''
            );
            CREATE INDEX IF NOT EXISTS wedding_debt_payments_debt_idx ON wedding_debt_payments (debt_id, paid_on);
            ALTER TABLE wedding_events ADD COLUMN IF NOT EXISTS lunar BOOLEAN NOT NULL DEFAULT false;
            UPDATE wedding_fixed_costs
              SET start_month = to_char(created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM')
              WHERE start_month IS NULL;

            -- 고정 회원 시간표에서 특정 코치가 특정 시간에 수업을 할 수
            -- 없음("마감")을 표시한다. 회원 배정(fixed_slots)과는 별개로 코치
            -- 단위로만 기록해, 그 시간대에 아직 고정 배정된 회원이 없어도
            -- "이 코치는 이 시간에 못 받는다"는 걸 미리 남겨둘 수 있게 한다.
            CREATE TABLE IF NOT EXISTS closed_slots (
              id SERIAL PRIMARY KEY,
              coach_id INTEGER NOT NULL REFERENCES coaches(id) ON DELETE CASCADE,
              weekday INTEGER NOT NULL,
              hour INTEGER NOT NULL,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
              UNIQUE (coach_id, weekday, hour)
            );

            -- "마감"은 요일별이 아니라 시간 단위 전체로 거는 게 실제 쓰임에 맞아
            -- (예: 19시를 마감하면 월~토 19시가 전부 마감), weekday 칸을 없애고
            -- 코치·시간 단위로 하나만 남게 바꾼다. 같은 코치가 여러 요일에 걸어둔
            -- 중복 행은 가장 먼저 만들어진(id가 가장 작은) 것만 남기고 합친다.
            DELETE FROM closed_slots a
              USING closed_slots b
              WHERE a.coach_id = b.coach_id AND a.hour = b.hour AND a.id > b.id;
            ALTER TABLE closed_slots DROP CONSTRAINT IF EXISTS closed_slots_coach_id_weekday_hour_key;
            ALTER TABLE closed_slots DROP COLUMN IF EXISTS weekday;
            ALTER TABLE closed_slots DROP CONSTRAINT IF EXISTS closed_slots_coach_id_hour_key;
            ALTER TABLE closed_slots ADD CONSTRAINT closed_slots_coach_id_hour_key UNIQUE (coach_id, hour);

            -- 대기자 명단: 저녁 시간대처럼 자리가 없어 아직 등록(결제)하지 못한
            -- 사람을 표시해둔다. 상담 단계(is_lead)와는 별개 플래그라, 결제로
            -- 정식 등록되는 순간(addPackage) 자동으로 꺼진다.
            ALTER TABLE members ADD COLUMN IF NOT EXISTS is_waitlisted BOOLEAN NOT NULL DEFAULT false;

            -- 가계부 개편: 종합소득세 예비비 폐지(만 34세까지 세액감면 대상이라
            -- 적립할 필요가 없음) + 고정비를 지출에 자동 반영.
            --
            -- 1) 지금까지 종합소득세 예비비에 쌓인 잔액을 전액 인출 처리해 0으로
            --    정리한다(거래 내역은 지우지 않고 보존, 잔액만 0). bal > 0 조건이
            --    있어 이미 0으로 정리된 뒤 이 구문이 다시 돌아도 또 쌓이지 않는다.
            INSERT INTO reserve_transactions (reserve_type, transaction_type, amount, year_month, memo, source)
            SELECT 'income_tax', 'withdrawal', bal,
                   to_char(now() AT TIME ZONE 'Asia/Seoul', 'YYYY-MM'),
                   '종합소득세 예비비 폐지로 잔액 정리', 'manual'
            FROM (
              SELECT COALESCE(SUM(CASE WHEN transaction_type = 'deposit' THEN amount ELSE -amount END), 0) AS bal
              FROM reserve_transactions WHERE reserve_type = 'income_tax'
            ) t
            WHERE bal > 0;

            -- 2) 자유 입력 고정비 목록 — 이름+금액을 몇 개든 등록해두면 가계부를
            --    열 때마다(lib/fixed-costs.ts ensureFixedCostExpenses) 이번 달
            --    지출에 자동으로 추가된다.
            CREATE TABLE IF NOT EXISTS fixed_costs (
              id SERIAL PRIMARY KEY,
              name TEXT NOT NULL,
              amount INTEGER NOT NULL DEFAULT 0,
              active BOOLEAN NOT NULL DEFAULT true,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            -- 자동으로 만들어진 그 달 지출을 지웠을 때, 같은 달엔 다시 생기지
            -- 않도록 기록해둔다(recurring_memo_skips와 같은 패턴).
            CREATE TABLE IF NOT EXISTS fixed_cost_skips (
              id SERIAL PRIMARY KEY,
              fixed_cost_id INTEGER NOT NULL REFERENCES fixed_costs(id) ON DELETE CASCADE,
              year_month TEXT NOT NULL,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
              UNIQUE (fixed_cost_id, year_month)
            );
            ALTER TABLE expenses ADD COLUMN IF NOT EXISTS fixed_cost_id INTEGER REFERENCES fixed_costs(id) ON DELETE SET NULL;
            CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_fixed_cost_month
              ON expenses(fixed_cost_id, year_month) WHERE fixed_cost_id IS NOT NULL;

            -- 홈 화면 위젯(Scriptable)이 코치별 주간 스케줄을 읽어갈 때 로그인
            -- 쿠키 대신 쓰는 비밀 토큰. 관리자 로그인은 공용 비밀번호 하나뿐이라
            -- (wedding_members.widget_token처럼 사람별로 두지 않고) 전역 토큰
            -- 하나만 둔다.
            CREATE TABLE IF NOT EXISTS admin_widget_tokens (
              token TEXT PRIMARY KEY,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );

            -- 3) 기존에 "종합소득세 계산용 설정값"으로만 쓰던 월세·관리비·소모품비·
            --    마케팅비를 고정비 목록으로 그대로 옮긴다. 고정비가 이미 하나라도
            --    있으면(이 구문이 다시 돌거나 그 사이 직접 추가/삭제한 경우) 다시
            --    만들지 않는다.
            INSERT INTO fixed_costs (name, amount, active)
            SELECT name, amount, true FROM (VALUES
              ('월세', (SELECT monthly_rent FROM income_tax_settings WHERE id = 1)),
              ('관리비', (SELECT monthly_utilities FROM income_tax_settings WHERE id = 1)),
              ('소모품비', (SELECT monthly_supplies FROM income_tax_settings WHERE id = 1)),
              ('마케팅비', (SELECT monthly_marketing FROM income_tax_settings WHERE id = 1))
            ) AS seed(name, amount)
            WHERE seed.amount IS NOT NULL AND seed.amount > 0
              AND NOT EXISTS (SELECT 1 FROM fixed_costs);

            -- 회원별 "인바디/운동 기록 측정" 주기 알림 설정. last_measured_at은
            -- 마지막으로 "오늘 측정함" 체크를 받은 PT 일지 날짜 — 다음 주기
            -- 계산의 기준점이다(없으면 회원 등록일 기준).
            CREATE TABLE IF NOT EXISTS member_measurement_reminders (
              member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
              cadence_type TEXT NOT NULL CHECK (cadence_type IN ('session', 'week', 'month')),
              interval_count INTEGER NOT NULL CHECK (interval_count > 0),
              message TEXT NOT NULL,
              last_measured_at TEXT,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
              updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );

            -- 회원 하나당 측정 알림을 여러 개(예: 매주 운동기록 + 매달 인바디) 둘
            -- 수 있도록 member_id 단일 기본키 대신 자체 id로 바꾼다. 기존에
            -- 회원당 하나씩 있던 행은 그대로 첫 번째 알림이 된다.
            ALTER TABLE member_measurement_reminders ADD COLUMN IF NOT EXISTS id SERIAL;
            ALTER TABLE member_measurement_reminders DROP CONSTRAINT IF EXISTS member_measurement_reminders_pkey;
            ALTER TABLE member_measurement_reminders ADD PRIMARY KEY (id);
            CREATE INDEX IF NOT EXISTS idx_member_measurement_reminders_member
              ON member_measurement_reminders(member_id);
            `,
          ),
          getPool().query(
            // 이름은 대표가 설정 화면에서 고쳤을 수 있어 그대로 두고, closed(완전
            // 휴무 여부)만 시드값으로 맞춘다 — 이미 배포된 2026/2027년 공휴일
            // 행은 ALTER로 막 생긴 closed 컬럼이 기본값 false라서, 이 UPDATE가
            // 없으면 설날·추석 연휴가 "단축 영업"으로 남는다.
            `INSERT INTO holidays (holiday_date, name, closed) VALUES ${SEED_HOLIDAYS_2026.map(
              (_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`,
            ).join(", ")}
             ON CONFLICT (holiday_date) DO UPDATE SET closed = EXCLUDED.closed;`,
            SEED_HOLIDAYS_2026.flat(),
          ),
          getPool().query(
            `INSERT INTO holidays (holiday_date, name, closed) VALUES ${SEED_HOLIDAYS_2027.map(
              (_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`,
            ).join(", ")}
             ON CONFLICT (holiday_date) DO UPDATE SET closed = EXCLUDED.closed;`,
            SEED_HOLIDAYS_2027.flat(),
          ),
        ]),
      )
      .then(() => undefined);
}

function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      // 콜드 스타트마다(서버리스 인스턴스가 새로 뜰 때마다) 이 함수가 다시
      // 실행되고, 이 DB 왕복은 매 요청의 모든 query() 호출보다 먼저 끝나야
      // 해서 체감 로딩 지연에 그대로 더해진다. schema_migrations 테이블은
      // 최초 배포 이후로는 거의 항상 이미 존재하므로, "테이블이 있다고
      // 가정하고 버전만 SELECT"를 먼저 시도해(왕복 1번) 그 흔한 경우를
      // 빠르게 처리하고, 테이블이 아직 없는 아주 드문 경우(완전히 새 DB)에만
      // CREATE TABLE까지 가는 더 느린 경로(왕복 2번)로 떨어진다 — 이전엔
      // 매번 CREATE TABLE IF NOT EXISTS부터 시작해 항상 왕복 2번을 썼다.
      let currentVersion: number;
      try {
        const { rows } = await getPool().query<{ version: number }>(
          `SELECT version FROM schema_migrations LIMIT 1`,
        );
        currentVersion = rows[0]?.version ?? 0;
        if (rows.length === 0) {
          await getPool().query(
            `INSERT INTO schema_migrations (version) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM schema_migrations)`,
          );
        }
      } catch {
        // 테이블 자체가 없는 경우(42P01) — 최초 1회(완전히 새 DB)만 여기로 온다.
        await getPool().query(`
          CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER NOT NULL DEFAULT 0);
          INSERT INTO schema_migrations (version)
            SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM schema_migrations);
        `);
        currentVersion = 0;
      }
      if (currentVersion >= SCHEMA_VERSION) return;

      await runFullMigration();
      await getPool().query(`UPDATE schema_migrations SET version = $1`, [SCHEMA_VERSION]);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

export const UNIQUE_VIOLATION = "23505";

export async function query<
  T extends QueryResultRow = QueryResultRow,
>(text: string, params?: unknown[]) {
  await ensureSchema();
  return getPool().query<T>(text, params);
}

export interface ReservationRow {
  id: number;
  name: string;
  age: number;
  phone: string;
  purposes: string[];
  purpose_note: string;
  reservation_date: string;
  reservation_hour: number;
  created_at: string;
  member_id: number | null;
  class_session_id: number | null;
}

export type EmploymentType = "regular" | "freelancer" | "team_lead" | "owner";

export interface CoachRow {
  id: number;
  name: string;
  phone: string;
  active: boolean;
  employment_type: EmploymentType;
  hired_at: string;
  is_team_lead: boolean;
  /** YYYY-MM-DD. 연도는 무시하고 월·일만 스케줄표 생일 표시에 쓴다. 미입력 시 빈 문자열. */
  birthday: string;
  /** 대표가 직접 신고한 4대보험 산정 기준 보수월액(원). 없으면(NULL) 당월
      급여 기준으로 계산한다 — lib/payroll/calculate.ts 참고. */
  declared_monthly_compensation: number | null;
  /** 월 의무수업(타임) 횟수를 근속기간과 무관하게 이 값으로 고정한다. 없으면
      (NULL) monthlyMandatorySessionsFor(입사일 기준 3개월/6개월 구간)로
      계산한다 — lib/payroll/calculate.ts 참고. */
  mandatory_sessions_override: number | null;
  /** 퇴사 처리(active=false)한 시각. 재직으로 전환하면 다시 null이 된다.
      한 달 넘게 이 상태로 남아있으면 코치 관리 목록에서 이름을 숨긴다. */
  deactivated_at: string | null;
  created_at: string;
}

/** 코치별 근무시간. 행이 없는 코치는 제한 없음(스튜디오 영업시간 전체가 근무시간).
    weekday_starts/weekday_ends는 5개 배열(0=월 ~ 4=금). */
export interface CoachWorkingHoursRow {
  coach_id: number;
  weekday_starts: number[];
  weekday_ends: number[];
  saturday_start: number;
  saturday_end: number;
}

/** coach_id가 null이면 "이 날짜는 당직자 없음"을 명시적으로 저장한 것. */
export interface DutyOverrideRow {
  override_date: string;
  coach_id: number | null;
}

export interface CoachLeaveRow {
  id: number;
  coach_id: number;
  leave_date: string;
  leave_type: string;
  direction: string | null;
  hours: number | null;
  created_at: string;
}

export interface PromoPostRow {
  id: number;
  coach_id: number;
  post_date: string;
  created_at: string;
}

export interface AdminDeviceRow {
  device_id: string;
  device_label: string;
  app_version: string;
  created_at: string;
  last_seen_at: string;
  revoked_at: string | null;
}

export interface HolidayRow {
  holiday_date: string;
  name: string;
  closed: boolean;
}

export type MemberStatus = "active" | "inactive";

export interface MemberRow {
  id: number;
  name: string;
  phone: string;
  coach_id: number | null;
  notes: string;
  referrer: string;
  available_times: string;
  /** "가능한 요일·시간" 그리드에서 고른 칸을 "weekday-hour"(0=월) 형태로 저장.
      available_times는 사람이 읽기 위한 요약 텍스트이고, 이 필드는 "이
      시간대에 가능한 회원"을 정확히 찾기 위한 용도(고정 회원 시간표 참고). */
  available_slots: string[];
  followup_status: string;
  followup_memo: string;
  followup_updated_at: string | null;
  improvement_direction: string;
  consultation_note: string;
  status: MemberStatus;
  token: string;
  created_at: string;
  deleted_at: string | null;
  is_lead: boolean;
  /** true면 "대기자 명단"에 표시된다. 결제로 정식 등록되면 자동으로 꺼진다. */
  is_waitlisted: boolean;
  /** 2:1 PT를 함께 받는 짝 회원의 id. 항상 서로를 가리키도록 유지된다(setDuoPartner). */
  duo_partner_id: number | null;
}

export type PtType = "1:1" | "2:1";

export type PaymentMethod = "card" | "transfer";

export interface PackageRow {
  id: number;
  /** 소속 회원이 삭제되면 정산 기록 보존을 위해 이 값만 null이 되고 행은 남는다. */
  member_id: number | null;
  total_sessions: number;
  price: number;
  purchased_at: string;
  note: string;
  pt_type: PtType;
  payment_method: PaymentMethod;
}

/** "고정"은 그 시간에 반드시 오는 확정 배정(한 코치당 시간대에 한 명만 가능).
    "flexible"은 가능한 후보 시간 — 한 회원이 여러 칸에 걸쳐 가질 수 있고,
    다른 회원과 겹쳐도 충돌로 보지 않는다. */
export type FixedSlotType = "fixed" | "flexible";

export interface FixedSlotRow {
  id: number;
  member_id: number;
  weekday: number;
  hour: number;
  slot_type: FixedSlotType;
  created_at: string;
}

/** 특정 코치가 특정 시간(모든 요일)에 수업을 받을 수 없음을 표시하는 "마감" 마킹.
    회원 배정과는 무관하게 코치 단위로 독립적으로 기록한다. */
export interface ClosedSlotRow {
  id: number;
  coach_id: number;
  hour: number;
  created_at: string;
}

export type ContractEntryType = "new" | "renewal";
// 초진 문진표·계약서·대시보드 통계가 공유하는 방문 경로 값 — 실제 선택지 목록은
// lib/intake-questionnaire.ts의 VISIT_CHANNEL_OPTIONS를 참고(단일 출처).
export type VisitChannel =
  | "blog"
  | "naver_cafe"
  | "instagram"
  | "signboard"
  | "banner"
  | "flyer"
  | "referral"
  | "other"
  | "";

export interface ContractRow {
  id: number;
  member_id: number;
  entry_type: ContractEntryType;
  pt_type: PtType;
  total_sessions: number;
  price: number;
  payment_method: PaymentMethod;
  rrn_front_encrypted: string;
  address: string;
  visit_channel: VisitChannel;
  visit_channel_referrer_name: string;
  visit_channel_other: string;
  purposes: string[];
  purpose_other: string;
  option_note: string;
  start_date: string;
  privacy_consent: boolean;
  /** 2:1 계약일 때 함께 등록하는 분의 이름. 별도 회원으로 등록되지 않고 계약서에만 기록된다. */
  companion_name: string;
  /** 2:1 계약일 때 함께 등록하는 분의 연락처. */
  companion_phone: string;
  /** 2:1 계약일 때 함께 등록하는 분의 주민등록번호 앞자리(암호화 저장). */
  companion_rrn_front_encrypted: string;
  /** 2:1 계약일 때 함께 등록하는 분의 주소. */
  companion_address: string;
  /** 2:1 계약일 때 함께 등록하는 분 본인의 개인정보 수집·이용 동의 여부. */
  companion_privacy_consent: boolean;
  signature_data_url: string | null;
  signed_at: string | null;
  created_at: string;
}

export interface AssessmentMovementEntry {
  romPassive: string;
  romActive: string;
  strength: string;
  compensation: string;
  /** 수동 가동 시 통증 척도(NRS 0~10). 빈 문자열이면 수동 시 통증 체크 해제. */
  painPassive: string;
  /** 능동 가동 시 통증 척도(NRS 0~10). 빈 문자열이면 능동 시 통증 체크 해제. */
  painActive: string;
}

export type AssessmentMovements = Record<string, AssessmentMovementEntry>;

export interface PainTriggerEntry {
  note: string;
  painScale: number | null;
}

export interface ExercisePerformanceEntry {
  exercise: string;
  note: string;
  weight: number | null;
  reps: number | null;
  rpe: number | null;
}

/** "기능적 움직임 검사"에서 미리 정의된 항목 외에 자유롭게 추가하는 검사 한 건. */
export interface CustomFunctionalTestEntry {
  title: string;
  note: string;
}

export interface AssessmentRow {
  id: number;
  member_id: number;
  evaluator_name: string;
  evaluated_at: string;
  movements: AssessmentMovements;
  core_note: string;
  squat_note: string;
  overhead_squat_note: string;
  pushup_note: string;
  hip_hinge_note: string;
  balance_note: string;
  ybt_note: string;
  custom_functional_tests: CustomFunctionalTestEntry[];
  // 레거시 단일 필드 — pain_triggers 도입 전에 저장된 평가에서만 값이 있다.
  pain_trigger_note: string;
  pain_scale: number | null;
  pain_triggers: PainTriggerEntry[];
  exercise_performance: ExercisePerformanceEntry[];
  odi_answers: Record<string, number>;
  ndi_answers: Record<string, number>;
  quickdash_answers: Record<string, number>;
  koos12_answers: Record<string, number>;
  faam_adl_answers: Record<string, number>;
  faam_sports_answers: Record<string, number>;
  nprs_rest: number | null;
  nprs_activity: number | null;
  functional_test_pain_free: Record<string, boolean>;
  hop_test_lsi: number | null;
  cmj_lsi: number | null;
  hamstring_lsi: number | null;
  asymptomatic_loading_weeks: number | null;
  startback_answers: Record<string, number>;
  created_at: string;
}

export interface PainMovementEntry {
  movement: string;
  nrsBest: number | null;
  nrsWorst: number | null;
  nrsCurrent: number | null;
}

export interface PtLogSetGroup {
  /** 숫자(kg)뿐 아니라 "밴드 3단계"처럼 변형 동작을 자유 텍스트로도 적을 수 있다. */
  weight: string | null;
  /** 숫자(회)뿐 아니라 "30초"처럼 유지 시간을 자유 텍스트로도 적을 수 있다. */
  reps: string | null;
  sets: number | null;
}

export interface PtLogCircuit {
  type: string;
  minutes: number | null;
  rounds: number | null;
  /** 주어진 운동(자유 텍스트). 예: "스쿼트 10개, 버피 10개". */
  workout: string;
}

export interface PtLogExercise {
  name: string;
  equipment: string;
  groups: PtLogSetGroup[];
  /** 그 운동에 대한 특이사항(자세 보정, 통증 반응 등 짧은 메모). */
  note: string;
  /** equipment가 "circuit"(서킷 트레이닝)일 때만 쓰는 AMRAP/TIMECAP/For Time/EMOM 기록. */
  circuit?: PtLogCircuit | null;
  /** "개인 운동"(personal_exercises)에서만 쓰는 완료 체크. PT 일지에서는 항상 undefined. */
  done?: boolean;
}

export interface PtLogRow {
  id: number;
  member_id: number;
  log_date: string;
  memo: string;
  pain_scale: number | null;
  performance_scale: number | null;
  exercises: PtLogExercise[];
  inbody_weight: number | null;
  inbody_skeletal_muscle_mass: number | null;
  inbody_body_fat_mass: number | null;
  inbody_body_fat_percentage: number | null;
  created_at: string;
}

/** 회원이 스스로 기록하는 "개인 운동". PT 일지와 exercises 구조가 동일하고,
    개인 운동은 항상 exercises[].done(완료 체크)을 함께 쓴다. */
export interface PersonalExerciseRow {
  id: number;
  member_id: number;
  log_date: string;
  memo: string;
  exercises: PtLogExercise[];
  created_at: string;
}

export interface IntakeQuestionnaireRow {
  id: number;
  member_id: number;
  intake_name: string;
  age: number | null;
  phone: string;
  visit_channel: string;
  visit_channel_referrer_name: string;
  visit_channel_other: string;
  exercise_purposes: string[];
  exercise_purpose_other: string;
  stance_leg: string;
  leg_cross: string;
  sleep_position: string;
  sleep_positions: string[];
  frequent_movement: string;
  sleep_hours: number | null;
  sleep_quality: string;
  stress_level: string;
  drinking: boolean;
  smoking: boolean;
  other_notes: string;
  pain_onset_period: string;
  pain_onset_type: string;
  pain_moi: string;
  pain_movements: PainMovementEntry[];
  pain_cycle_situation: string;
  pain_cycle_morning: string;
  pain_cycle_noon: string;
  pain_cycle_evening: string;
  pain_cycle_night: string;
  pain_characteristics: string[];
  pain_characteristics_other: string;
  improve_factors: string;
  worsen_factors: string;
  perceived_cause: string;
  post_pain_action: string;
  past_same_pain_history: string;
  past_treatment: string;
  major_complaint: string;
  minor_complaint: string;
  startback_answers: Record<string, number>;
  odi_answers: Record<string, number>;
  ndi_answers: Record<string, number>;
  quickdash_answers: Record<string, number>;
  koos12_answers: Record<string, number>;
  faam_adl_answers: Record<string, number>;
  faam_sports_answers: Record<string, number>;
  body_diagram_front: string;
  body_diagram_back: string;
  body_diagram_left: string;
  body_diagram_right: string;
  body_diagram_feet: string;
  body_diagram_hands: string;
  /** 초진 때 측정한 인바디(체성분). PT 일지의 인바디 기록(pt_logs.inbody_*)과
      같은 네 가지 값이지만 별도 컬럼 — 초진 시점의 기준값(베이스라인)으로만
      쓰고 PT 일지 인바디 그래프에는 합쳐 넣지 않는다. */
  inbody_weight: number | null;
  inbody_skeletal_muscle_mass: number | null;
  inbody_body_fat_mass: number | null;
  inbody_body_fat_percentage: number | null;
  created_at: string;
  updated_at: string;
}

// "done"은 개인 일정(memo)을 완료 처리했을 때만 쓰는 상태 — PT 수업/상담에는 쓰지 않는다.
export type SessionStatus = "reserved" | "no_show" | "cancelled" | "done";
export type SessionEntryType = "session" | "consultation" | "trial" | "memo" | "blocked";

export interface ClassSessionRow {
  id: number;
  member_id: number | null;
  coach_id: number;
  session_date: string;
  session_hour: number;
  session_minute: number;
  status: SessionStatus;
  memo: string;
  entry_type: SessionEntryType;
  pt_type: PtType;
  created_at: string;
  reminder_sent_at: string | null;
}

export type NoticeCategory = "notice" | "event";

export interface NoticeRow {
  id: number;
  category: NoticeCategory;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface ExpenseRow {
  id: number;
  year_month: string;
  item: string;
  amount: number;
  quantity: number;
  note: string;
  created_at: string;
  /** 고정비가 자동으로 만든 지출이면 그 고정비 id, 직접 추가한 지출이면 null. */
  fixed_cost_id: number | null;
}

/** 매달 지출에 자동으로 추가되는 고정비(월세·보험료 등) 목록. */
export interface FixedCostRow {
  id: number;
  name: string;
  amount: number;
  active: boolean;
  created_at: string;
}

export interface PayrollRecordRow {
  id: number;
  coach_id: number | null;
  employee_name: string;
  year_month: string;
  employment_type: EmploymentType;
  hired_at: string;
  is_team_lead: boolean;
  session_count_1on1: number;
  session_count_2on1: number;
  referral_payment_amount: number;
  referral_entries: unknown;
  result: unknown;
  created_at: string;
  is_manually_edited: boolean;
}

/** 코치별로 영구 보관하는 소개 결제 내역 한 건. 특정 급여 월에 종속되지 않고
    (payroll_records.referral_entries는 저장 시점의 스냅샷일 뿐), 관리자가
    명시적으로 삭제하기 전까지 계속 살아있어 급여를 계산할 때마다 인센티브
    산정에 반영된다. */
export interface CoachReferralEntryRow {
  id: number;
  coach_id: number;
  note: string;
  amount: number;
  created_at: string;
}

export interface InsuranceSettingsRow {
  id: number;
  national_pension_rate: number;
  national_pension_cap: number;
  health_insurance_rate: number;
  long_term_care_rate: number;
  employment_insurance_rate: number;
  updated_at: string;
}

export type ReserveTransactionType = "deposit" | "withdrawal";
export type ReserveTransactionSource = "monthly_settlement" | "manual";

export interface ReserveTransactionRow {
  id: number;
  reserve_type: string;
  transaction_type: ReserveTransactionType;
  amount: number;
  year_month: string;
  memo: string;
  source: ReserveTransactionSource;
  created_at: string;
}

export interface ScheduleMemoRow {
  id: number;
  content: string;
  created_at: string;
}

/** 설정 페이지 메모장 — 스케줄표 메모(ScheduleMemoRow)와 별개의 목록이지만 행 모양은 같다. */
export type SettingsMemoRow = ScheduleMemoRow;

/** 회원별 "목표" 메모장 — 관리자만 작성·수정·삭제할 수 있고, 회원 페이지에는 읽기 전용으로 보인다. */
export interface GoalMemoRow {
  id: number;
  member_id: number;
  content: string;
  created_at: string;
}

export type MeasurementCadenceType = "session" | "week" | "month";

export interface MeasurementReminderRow {
  id: number;
  member_id: number;
  cadence_type: MeasurementCadenceType;
  interval_count: number;
  message: string;
  last_measured_at: string | null;
  created_at: string;
  updated_at: string;
}

export type RecurringEventCycle = "monthly" | "quarterly" | "weekly" | "biweekly";

export interface RecurringEventRow {
  id: number;
  name: string;
  cycle: RecurringEventCycle;
  day_of_month: number;
  /** cycle이 'weekly'/'biweekly'일 때는 1=월~5=금(주말은 고를 수 없음). cycle이
      'monthly'/'quarterly'이고 week_of_month가 채워져 있을 때는 1=월~6=토(토요일도
      가능 — 정식 영업일이라). */
  day_of_week: number | null;
  /** cycle이 'monthly'/'quarterly'일 때만 의미가 있다. null이면 day_of_month(날짜)
      기준, 1~4면 그 달의 day_of_week 요일 중 N번째, 5면 마지막 occurrence. */
  week_of_month: number | null;
  start_hour: number;
  end_hour: number;
  enabled: boolean;
  /** true면 스케줄표 개인 일정 대신 요일별 메모장에 이름 한 줄로만 표시된다. */
  as_memo: boolean;
  created_at: string;
}
