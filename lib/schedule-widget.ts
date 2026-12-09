import { randomBytes } from "crypto";
import { query } from "./db";
import { listCoaches, listCoachSessionsInRange } from "./schedule";
import { addDaysToKey, koreaTodayKey, mondayOfWeek } from "./date";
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

/** session=PT 수업, consultation=상담, memo=개인 일정, blocked=수업 불가 —
    실제 스케줄표(app/admin/schedule/schedule-grid.tsx의 CATEGORY_LABELS)와
    같은 네 가지 종류를 그대로 위젯에도 보여준다. */
export type CoachWeekScheduleItemKind = "session" | "consultation" | "memo" | "blocked";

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
  const dateKeys = Array.from({ length: 6 }, (_, i) => addDaysToKey(monday, i));
  const [sessions, dailyMemos] = await Promise.all([
    listCoachSessionsInRange(coach.id, monday, saturday),
    getDailyScheduleMemos(dateKeys),
  ]);

  const FALLBACK_LABEL: Record<Exclude<CoachWeekScheduleItemKind, "session">, string> = {
    consultation: "상담",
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
      // 상담은 메모(전화번호 등 자유 입력)를 그대로 보여주면 길고 알아보기
      // 힘들어서 "상담 - 이름"처럼 종류를 먼저 밝힌다. 개인 일정·수업
      // 불가는 메모 자체가 사유라 그대로 둔다.
      const label = s.memo || FALLBACK_LABEL[s.entry_type];
      day.items.push({
        name: s.entry_type === "consultation" ? `상담 - ${label}` : label,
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

  return { coachName: coach.name, weekLabel, days };
}
