import { randomBytes } from "crypto";
import { query } from "./db";
import { listCoaches, listCoachSessionsInRange } from "./schedule";
import { addDaysToKey, koreaTodayKey, mondayOfWeek, weekdayIndexMonFirst } from "./date";
import { getDailyScheduleMemos } from "./daily-schedule-memos";
import { parseDailyMemoItems } from "./daily-memo-checklist";

const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토"];

/** 홈 화면 위젯(Scriptable)용 비밀 토큰(없으면 만든다). 관리자 로그인은 공용
    비밀번호 하나뿐이라, 토큰도 사람별이 아니라 전역으로 하나만 둔다. */
export async function getAdminWidgetToken(renew = false): Promise<string> {
  if (!renew) {
    const { rows } = await query<{ token: string }>(
      `SELECT token FROM admin_widget_tokens ORDER BY created_at DESC LIMIT 1`,
    );
    if (rows[0]?.token) return rows[0].token;
  }
  const token = randomBytes(24).toString("base64url");
  // 전역 토큰 하나만 유효하게 유지한다 — 새로 만들면 예전 주소는 바로 끊긴다.
  await query(`DELETE FROM admin_widget_tokens`);
  await query(`INSERT INTO admin_widget_tokens (token) VALUES ($1)`, [token]);
  return token;
}

export async function isValidAdminWidgetToken(token: string): Promise<boolean> {
  if (!token || token.length < 20) return false;
  const { rows } = await query(`SELECT 1 FROM admin_widget_tokens WHERE token = $1`, [token]);
  return rows.length > 0;
}

/** session=PT 수업, consultation=상담, trial=체험, memo=개인 일정, blocked=수업 불가 —
    실제 스케줄표(app/admin/schedule/schedule-grid.tsx의 CATEGORY_LABELS)와
    같은 다섯 가지 종류를 그대로 위젯에도 보여준다. */
export type CoachWeekScheduleItemKind = "session" | "consultation" | "trial" | "memo" | "blocked";

export interface CoachWeekScheduleItem {
  name: string;
  ordinal: number;
  total: number;
  hour: number;
  minute: number;
  kind: CoachWeekScheduleItemKind;
}

export interface CoachWeekScheduleDay {
  date: string;
  weekday: string;
  items: CoachWeekScheduleItem[];
  /** 날짜 칸 바로 아래 체크리스트 — 코치와 무관하게 날짜 하나에 하나씩만
      있다(daily_schedule_memos). 실제 스케줄표에서 요일 칸 머리에 보이는
      "식물 물주기" 같은 할일 목록과 같다. */
  checklist: { text: string; done: boolean }[];
}

export interface CoachWeekSchedule {
  coachName: string;
  weekLabel: string;
  weekOffset: number;
  days: CoachWeekScheduleDay[];
}

/** 코치 이름으로 한 주(월~토, 스튜디오가 쉬는 일요일은 뺀다) PT 수업
    일정을 모은다. weekOffset은 이번 주 기준으로 몇 주 뒤/앞인지(0=이번 주,
    1=다음 주, -1=지난 주) — 위젯을 여러 개 쌓아 좌우로 스와이프하면 서로
    다른 주가 보이게 하는 용도. 홈 화면 위젯이 읽어가는 용도라 코치를 못
    찾으면 null. */
export async function getCoachWeekScheduleByName(
  coachName: string,
  weekOffset = 0,
): Promise<CoachWeekSchedule | null> {
  const trimmed = coachName.trim();
  if (!trimmed) return null;
  const coaches = await listCoaches(true);
  const coach = coaches.find((c) => c.name.trim() === trimmed);
  if (!coach) return null;

  // 스튜디오는 일요일에 쉬므로, 일요일에는 "이번 주"를 방금 끝난 주가 아니라
  // 바로 다음 날부터 시작하는 다음 주로 본다(mondayOfWeek는 표준 월~일
  // 기준이라 일요일을 그 전 월요일이 속한 주의 마지막 날로 본다 — 위젯에는
  // 맞지 않아 하루 앞당겨 계산한다).
  const todayKey = koreaTodayKey();
  const anchorKey = weekdayIndexMonFirst(todayKey) === 6 ? addDaysToKey(todayKey, 1) : todayKey;
  const monday = addDaysToKey(mondayOfWeek(anchorKey), weekOffset * 7);
  const saturday = addDaysToKey(monday, 5);
  const dateKeys = Array.from({ length: 6 }, (_, i) => addDaysToKey(monday, i));
  const [sessions, dailyMemos] = await Promise.all([
    listCoachSessionsInRange(coach.id, monday, saturday),
    getDailyScheduleMemos(dateKeys),
  ]);

  const FALLBACK_LABEL: Record<Exclude<CoachWeekScheduleItemKind, "session">, string> = {
    consultation: "상담",
    trial: "체험",
    memo: "개인 일정",
    blocked: "수업 불가",
  };

  const days: CoachWeekScheduleDay[] = dateKeys.map((date, i) => ({
    date,
    weekday: WEEKDAY_LABELS[i],
    items: [],
    checklist: parseDailyMemoItems(dailyMemos[date] ?? ""),
  }));
  const byDate = new Map(days.map((d) => [d.date, d]));

  for (const s of sessions) {
    if (s.status === "cancelled") continue;
    const day = byDate.get(s.session_date);
    if (!day) continue;
    if (s.entry_type === "session") {
      if (!s.member_name) continue;
      day.items.push({
        name: s.member_name,
        ordinal: Number(s.ordinal ?? 0),
        total: Number(s.total_sessions ?? 0),
        hour: s.session_hour,
        minute: s.session_minute,
        kind: "session",
      });
    } else {
      // 상담/개인 일정/수업 불가는 member_name이 없어 메모(자유 입력)를
      // 그대로 이름 자리에 쓴다. 종류 구분은 위젯 쪽에서 색(및 상담은
      // 기호)으로 하므로 여기서는 텍스트를 더 붙이지 않는다 — "상담 - "를
      // 매번 붙이면 좁은 칸에서 정작 이름이 잘려버린다.
      day.items.push({
        name: s.memo || FALLBACK_LABEL[s.entry_type],
        ordinal: 0,
        total: 0,
        hour: s.session_hour,
        minute: s.session_minute,
        kind: s.entry_type,
      });
    }
  }

  const [, mm1, dd1] = monday.split("-");
  const [, mm2, dd2] = saturday.split("-");
  const weekLabel = `${Number(mm1)}.${Number(dd1)} - ${Number(mm2)}.${Number(dd2)}`;

  return { coachName: coach.name, weekLabel, weekOffset, days };
}
