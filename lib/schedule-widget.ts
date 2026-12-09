import { randomBytes } from "crypto";
import { query } from "./db";
import { listCoaches, listCoachSessionsInRange } from "./schedule";
import { addDaysToKey, koreaTodayKey, mondayOfWeek } from "./date";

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

export interface CoachWeekScheduleItem {
  name: string;
  ordinal: number;
  total: number;
  hour: number;
  minute: number;
}

export interface CoachWeekScheduleDay {
  date: string;
  weekday: string;
  items: CoachWeekScheduleItem[];
}

export interface CoachWeekSchedule {
  coachName: string;
  weekLabel: string;
  days: CoachWeekScheduleDay[];
}

/** 코치 이름으로 이번 주(월~토, 스튜디오가 쉬는 일요일은 뺀다) PT 수업
    일정을 모은다. 홈 화면 위젯이 읽어가는 용도라 코치를 못 찾으면 null. */
export async function getCoachWeekScheduleByName(coachName: string): Promise<CoachWeekSchedule | null> {
  const trimmed = coachName.trim();
  if (!trimmed) return null;
  const coaches = await listCoaches(true);
  const coach = coaches.find((c) => c.name.trim() === trimmed);
  if (!coach) return null;

  const monday = mondayOfWeek(koreaTodayKey());
  const saturday = addDaysToKey(monday, 5);
  const sessions = await listCoachSessionsInRange(coach.id, monday, saturday);

  const days: CoachWeekScheduleDay[] = Array.from({ length: 6 }, (_, i) => ({
    date: addDaysToKey(monday, i),
    weekday: WEEKDAY_LABELS[i],
    items: [],
  }));
  const byDate = new Map(days.map((d) => [d.date, d]));

  for (const s of sessions) {
    if (s.entry_type !== "session" || s.status === "cancelled") continue;
    if (!s.member_name) continue;
    const day = byDate.get(s.session_date);
    if (!day) continue;
    day.items.push({
      name: s.member_name,
      ordinal: Number(s.ordinal ?? 0),
      total: Number(s.total_sessions ?? 0),
      hour: s.session_hour,
      minute: s.session_minute,
    });
  }

  const [, mm1, dd1] = monday.split("-");
  const [, mm2, dd2] = saturday.split("-");
  const weekLabel = `${Number(mm1)}.${Number(dd1)} - ${Number(mm2)}.${Number(dd2)}`;

  return { coachName: coach.name, weekLabel, days };
}
