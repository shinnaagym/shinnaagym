// 결혼 준비 사이트 DB 접근(서버 전용).
import { randomBytes } from "crypto";
import { query } from "../db";
import { hashPassword, toMember } from "./auth";
import { savingDates, todayKST } from "./dates";
import {
  MEMBER_COLORS,
  type RepeatRule,
  type WeddingBudgetItem,
  type WeddingDday,
  type WeddingEvent,
  type WeddingExpense,
  type WeddingFixedCost,
  type WeddingHabit,
  type WeddingTodo,
  type WeddingInvite,
  type WeddingIncome,
  type WeddingMember,
  type SavingKind,
  type SavingRepeat,
  type WeddingSaving,
  type WeddingSettings,
  type WeddingDebt,
  type WeddingTrip,
  type WeddingTripItem,
  type WeddingTripPlan,
} from "./types";

export function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

// ── 구성원 ────────────────────────────────────────────────────────────────

export async function listMembers(): Promise<WeddingMember[]> {
  const { rows } = await query<{ id: number; name: string; color: string; is_owner: boolean }>(
    `SELECT id, name, color, is_owner FROM wedding_members ORDER BY is_owner DESC, id`,
  );
  return rows.map(toMember);
}

export async function countMembers(): Promise<number> {
  const { rows } = await query<{ n: string }>(`SELECT COUNT(*) AS n FROM wedding_members`);
  return Number(rows[0]?.n ?? 0);
}

export async function findMemberForLogin(name: string) {
  const { rows } = await query<{ id: number; password_hash: string }>(
    `SELECT id, password_hash FROM wedding_members WHERE name_key = $1`,
    [nameKey(name)],
  );
  return rows[0] ?? null;
}

/** 이름이 이미 있으면 null. */
export async function createMember(name: string, password: string, isOwner: boolean): Promise<number | null> {
  const n = await countMembers();
  const color = MEMBER_COLORS[n % MEMBER_COLORS.length];
  const { rows } = await query<{ id: number }>(
    `INSERT INTO wedding_members (name, name_key, password_hash, color, is_owner)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (name_key) DO NOTHING RETURNING id`,
    [name.trim(), nameKey(name), hashPassword(password), color, isOwner],
  );
  return rows[0]?.id ?? null;
}

/** 첫 구성원 생성은 경쟁 상황에서도 정확히 한 명만 되도록 테이블이 비어있을 때만 넣는다. */
export async function createFirstOwner(name: string, password: string): Promise<number | null> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO wedding_members (name, name_key, password_hash, color, is_owner)
     SELECT $1, $2, $3, $4, true WHERE NOT EXISTS (SELECT 1 FROM wedding_members)
     RETURNING id`,
    [name.trim(), nameKey(name), hashPassword(password), MEMBER_COLORS[0]],
  );
  return rows[0]?.id ?? null;
}

export async function updateMemberProfile(
  id: number,
  patch: { name?: string; color?: string; password?: string },
): Promise<"ok" | "duplicate"> {
  if (patch.name) {
    const { rows } = await query(`SELECT 1 FROM wedding_members WHERE name_key = $1 AND id <> $2`, [
      nameKey(patch.name),
      id,
    ]);
    if (rows.length) return "duplicate";
    await query(`UPDATE wedding_members SET name = $2, name_key = $3 WHERE id = $1`, [
      id,
      patch.name.trim(),
      nameKey(patch.name),
    ]);
  }
  if (patch.color) await query(`UPDATE wedding_members SET color = $2 WHERE id = $1`, [id, patch.color]);
  if (patch.password) {
    await query(`UPDATE wedding_members SET password_hash = $2 WHERE id = $1`, [id, hashPassword(patch.password)]);
  }
  return "ok";
}

export async function removeMember(id: number): Promise<void> {
  await query(`DELETE FROM wedding_members WHERE id = $1 AND is_owner = false`, [id]);
}

// ── 초대 ──────────────────────────────────────────────────────────────────

/** memberId를 주면 새 가입 링크가 아니라 그 구성원으로 바로 들어오는 로그인 링크가 된다. */
export async function createInvite(createdBy: number, memberId: number | null = null): Promise<string> {
  const token = randomBytes(18).toString("base64url");
  await query(
    `INSERT INTO wedding_invites (token, created_by, member_id, expires_at) VALUES ($1, $2, $3, now() + interval '7 days')`,
    [token, createdBy, memberId],
  );
  return token;
}

export async function listOpenInvites(): Promise<WeddingInvite[]> {
  const { rows } = await query<{ token: string; expires_at: Date; created_at: Date; member_name: string | null }>(
    `SELECT i.token, i.expires_at, i.created_at, m.name AS member_name FROM wedding_invites i
     LEFT JOIN wedding_members m ON m.id = i.member_id
     WHERE i.used_at IS NULL AND i.expires_at > now() ORDER BY i.created_at DESC`,
  );
  return rows.map((r) => ({
    token: r.token,
    memberName: r.member_name,
    expiresAt: new Date(r.expires_at).toISOString(),
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

/** 유효한 링크면 종류를 돌려준다: 새 가입(member null) 또는 특정 구성원 로그인 링크. */
export async function getOpenInvite(token: string): Promise<{ member: { id: number; name: string } | null } | null> {
  const { rows } = await query<{ member_id: number | null; member_name: string | null }>(
    `SELECT i.member_id, m.name AS member_name FROM wedding_invites i
     LEFT JOIN wedding_members m ON m.id = i.member_id
     WHERE i.token = $1 AND i.used_at IS NULL AND i.expires_at > now()`,
    [token],
  );
  if (!rows[0]) return null;
  const r = rows[0];
  return { member: r.member_id && r.member_name ? { id: r.member_id, name: r.member_name } : null };
}

/** 가입용 초대를 원자적으로 사용 처리한다. 이미 쓰였거나 만료면 false. */
export async function claimInvite(token: string): Promise<boolean> {
  const { rowCount } = await query(
    `UPDATE wedding_invites SET used_at = now()
     WHERE token = $1 AND member_id IS NULL AND used_at IS NULL AND expires_at > now()`,
    [token],
  );
  return (rowCount ?? 0) > 0;
}

/** 로그인 링크를 사용 처리하고 대상 구성원 id를 돌려준다. */
export async function claimLoginLink(token: string): Promise<number | null> {
  const { rows } = await query<{ member_id: number }>(
    `UPDATE wedding_invites SET used_at = now(), used_by = member_id
     WHERE token = $1 AND member_id IS NOT NULL AND used_at IS NULL AND expires_at > now()
     RETURNING member_id`,
    [token],
  );
  return rows[0]?.member_id ?? null;
}

export async function markInviteUsedBy(token: string, memberId: number): Promise<void> {
  await query(`UPDATE wedding_invites SET used_by = $2 WHERE token = $1`, [token, memberId]);
}

export async function releaseInvite(token: string): Promise<void> {
  await query(`UPDATE wedding_invites SET used_at = NULL WHERE token = $1 AND used_by IS NULL`, [token]);
}

export async function deleteInvite(token: string): Promise<void> {
  await query(`DELETE FROM wedding_invites WHERE token = $1`, [token]);
}

// ── 설정 ──────────────────────────────────────────────────────────────────

export async function getSettings(): Promise<WeddingSettings> {
  const { rows } = await query<{ key: string; value: string }>(`SELECT key, value FROM wedding_settings`);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    weddingDate: map.get("wedding_date") || null,
    startDate: map.get("start_date") || null,
    title: map.get("title") || "종수진♥️",
  };
}

export async function saveSetting(key: "wedding_date" | "start_date" | "title", value: string | null) {
  if (!value) {
    await query(`DELETE FROM wedding_settings WHERE key = $1`, [key]);
    return;
  }
  await query(
    `INSERT INTO wedding_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, value],
  );
}

// ── 조회 ──────────────────────────────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function listEvents(): Promise<WeddingEvent[]> {
  const { rows } = await query<any>(`SELECT * FROM wedding_events ORDER BY start_date, start_time NULLS FIRST, id`);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    ownerId: r.owner_id,
    allDay: r.all_day,
    startDate: r.start_date,
    startTime: r.start_time,
    endDate: r.end_date,
    endTime: r.end_time,
    repeat: r.repeat as RepeatRule,
    lunar: r.lunar === true,
    color: r.color,
    memo: r.memo,
  }));
}

export async function listDdays(): Promise<WeddingDday[]> {
  const { rows } = await query<any>(`SELECT * FROM wedding_ddays ORDER BY pinned DESC, date, id`);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    date: r.date,
    emoji: r.emoji,
    color: r.color,
    pinned: r.pinned,
    yearly: r.yearly,
  }));
}

export async function listIncomes(month: string): Promise<WeddingIncome[]> {
  const { rows } = await query<any>(`SELECT * FROM wedding_incomes WHERE month = $1 ORDER BY member_id, id`, [month]);
  return rows.map((r) => ({ id: r.id, memberId: r.member_id, month: r.month, label: r.label, amount: Number(r.amount) }));
}

export async function listFixedCosts(): Promise<WeddingFixedCost[]> {
  const { rows } = await query<any>(
    `SELECT * FROM wedding_fixed_costs ORDER BY owner_id NULLS LAST, pay_day NULLS LAST, id`,
  );
  return rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    name: r.name,
    category: r.category,
    amount: Number(r.amount),
    payDay: r.pay_day,
    active: r.active,
    startMonth: r.start_month,
    memo: r.memo,
  }));
}

export async function listExpenses(month: string): Promise<WeddingExpense[]> {
  const { rows } = await query<any>(
    `SELECT * FROM wedding_expenses WHERE spent_on >= $1 AND spent_on < $2 ORDER BY spent_on DESC, id DESC`,
    [`${month}-01`, `${month}-32`],
  );
  return rows.map((r) => ({
    id: r.id,
    spentOn: r.spent_on,
    ownerId: r.owner_id,
    category: r.category,
    amount: Number(r.amount),
    memo: r.memo,
  }));
}

function toSaving(r: any): WeddingSaving {
  return {
    id: r.id,
    spentOn: r.spent_on,
    startOn: r.spent_on,
    repeat: (r.repeat ?? "none") as SavingRepeat,
    repeatEnd: r.repeat_end ?? null,
    ownerId: r.owner_id,
    kind: r.kind as SavingKind,
    name: r.name,
    amount: Number(r.amount),
    memo: r.memo,
  };
}

/** [from, to] 기간과 겹칠 수 있는 투자·적금 원본(반복이면 그 전에 시작한 것도). */
async function savingRowsUpTo(to: string, from = "0000-00-00"): Promise<WeddingSaving[]> {
  const { rows } = await query<any>(
    `SELECT * FROM wedding_savings
     WHERE spent_on <= $1
       AND ((repeat = 'none' AND spent_on >= $2) OR (repeat <> 'none' AND (repeat_end IS NULL OR repeat_end >= $2)))`,
    [to, from],
  );
  return rows.map(toSaving);
}

/** 반복 기록을 회차별로 펼친다. capRepeatAt가 있으면 반복 회차는 그날까지만(누적 합계용: 아직 안 넣은 미래 회차 제외). */
function expandSavings(list: WeddingSaving[], from: string, to: string, capRepeatAt?: string): WeddingSaving[] {
  const out: WeddingSaving[] = [];
  for (const s of list) {
    const end = s.repeat !== "none" && capRepeatAt && (!s.repeatEnd || capRepeatAt < s.repeatEnd) ? capRepeatAt : s.repeatEnd;
    for (const date of savingDates(s.startOn, s.repeat, from, to, end)) out.push({ ...s, spentOn: date });
  }
  return out;
}

export async function listSavings(month: string): Promise<WeddingSaving[]> {
  const from = `${month}-01`;
  const to = `${month}-31`;
  return expandSavings(await savingRowsUpTo(to, from), from, to).sort(
    (a, b) => b.spentOn.localeCompare(a.spentOn) || b.id - a.id,
  );
}

export interface SavingsTotals {
  yearInvest: number;
  yearSaving: number;
  allInvest: number;
  allSaving: number;
}

/** 올해 누적 / 전체 누적 투자·적금 합계 */
export async function savingsTotals(year: string): Promise<SavingsTotals> {
  // 반복 기록은 오늘까지 넣은 회차만 누적에 센다(한 번 기록은 날짜와 상관없이 그대로).
  const all = expandSavings(await savingRowsUpTo("9999-12-31"), "0000-00-00", "9999-12-31", todayKST());
  const t: SavingsTotals = { yearInvest: 0, yearSaving: 0, allInvest: 0, allSaving: 0 };
  for (const s of all) {
    const inYear = s.spentOn.startsWith(`${year}-`);
    if (s.kind === "invest") {
      t.allInvest += s.amount;
      if (inYear) t.yearInvest += s.amount;
    } else {
      t.allSaving += s.amount;
      if (inYear) t.yearSaving += s.amount;
    }
  }
  return t;
}

export interface YearMonthRow {
  month: string;
  income: number;
  spent: number;
  invest: number;
  saving: number;
  repay: number;
  hasData: boolean;
}

/** 연간 보기용: 해당 연도 12개월의 수입·지출·투자·적금 합계(둘 합산). 고정비는 호출부에서 계산. */
export async function yearTotals(year: string): Promise<YearMonthRow[]> {
  const like = `${year}-%`;
  const [inc, exp, savList, rep] = await Promise.all([
    query<any>(`SELECT month, SUM(amount) AS t FROM wedding_incomes WHERE month LIKE $1 GROUP BY month`, [like]),
    query<any>(
      `SELECT substring(spent_on, 1, 7) AS month, SUM(amount) AS t FROM wedding_expenses WHERE spent_on LIKE $1 AND category <> '생활비' GROUP BY 1`,
      [like],
    ),
    savingRowsUpTo(`${year}-12-31`, `${year}-01-01`),
    query<any>(`SELECT substring(paid_on, 1, 7) AS month, SUM(amount) AS t FROM wedding_debt_payments WHERE paid_on LIKE $1 GROUP BY 1`, [like]),
  ]);
  const rows: YearMonthRow[] = Array.from({ length: 12 }, (_, i) => ({
    month: `${year}-${String(i + 1).padStart(2, "0")}`,
    income: 0,
    spent: 0,
    invest: 0,
    saving: 0,
    repay: 0,
    hasData: false,
  }));
  const at = (m: string) => rows[Number(m.slice(5, 7)) - 1];
  for (const r of inc.rows) Object.assign(at(r.month), { income: Number(r.t), hasData: true });
  for (const r of exp.rows) Object.assign(at(r.month), { spent: Number(r.t), hasData: true });
  for (const r of rep.rows) Object.assign(at(r.month), { repay: Number(r.t), hasData: true });
  for (const s of expandSavings(savList, `${year}-01-01`, `${year}-12-31`)) {
    const row = at(s.spentOn.slice(0, 7));
    row.hasData = true;
    if (s.kind === "invest") row.invest += s.amount;
    else row.saving += s.amount;
  }
  return rows;
}

export async function listBudgetItems(): Promise<WeddingBudgetItem[]> {
  const { rows } = await query<any>(`SELECT * FROM wedding_budget_items ORDER BY category, id`);
  return rows.map((r) => ({
    id: r.id,
    category: r.category,
    item: r.item,
    budget: Number(r.budget),
    actual: Number(r.actual),
    paid: r.paid,
    dueDate: r.due_date,
    memo: r.memo,
  }));
}
// ── 여행 ──────────────────────────────────────────────────────────────────

function toTrip(r: any): WeddingTrip {
  return {
    id: r.id,
    title: r.title,
    destination: r.destination,
    startDate: r.start_date,
    endDate: r.end_date,
    memo: r.memo,
    itemCount: Number(r.item_count ?? 0),
    checkedCount: Number(r.checked_count ?? 0),
  };
}

const TRIP_SELECT = `SELECT t.*,
  (SELECT count(*) FROM wedding_trip_items i WHERE i.trip_id = t.id) AS item_count,
  (SELECT count(*) FROM wedding_trip_items i WHERE i.trip_id = t.id AND i.checked) AS checked_count
  FROM wedding_trips t`;

export async function listTrips(): Promise<WeddingTrip[]> {
  const { rows } = await query<any>(`${TRIP_SELECT} ORDER BY t.start_date, t.id`);
  return rows.map(toTrip);
}

export async function getTrip(id: number): Promise<WeddingTrip | null> {
  const { rows } = await query<any>(`${TRIP_SELECT} WHERE t.id = $1`, [id]);
  return rows[0] ? toTrip(rows[0]) : null;
}

export async function listTripPlans(tripId: number): Promise<WeddingTripPlan[]> {
  const { rows } = await query<any>(
    `SELECT * FROM wedding_trip_plans WHERE trip_id = $1 ORDER BY day, time NULLS FIRST, id`,
    [tripId],
  );
  return rows.map((r) => ({ id: r.id, tripId: r.trip_id, day: r.day, time: r.time, title: r.title, place: r.place, memo: r.memo }));
}

export async function listTripItems(tripId: number): Promise<WeddingTripItem[]> {
  const { rows } = await query<any>(`SELECT * FROM wedding_trip_items WHERE trip_id = $1 ORDER BY id`, [tripId]);
  return rows.map((r) => ({ id: r.id, tripId: r.trip_id, name: r.name, ownerId: r.owner_id, checked: r.checked }));
}
// ── 할일·습관 ──────────────────────────────────────────────────────────────

function toTodo(r: any): WeddingTodo {
  return {
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    date: r.date,
    done: r.done,
    color: r.color,
    memo: r.memo,
    firstDate: r.first_date,
    secret: r.secret === true,
  };
}

/**
 * 체크하지 못한 지난 할일을 오늘(KST)로 옮긴다. 다음 날에도 못 하면 또 다음 날로 —
 * 체크해야만 그 날짜에 머문다. 읽을 때마다 먼저 실행하므로 따로 예약 작업이 필요 없다.
 */
export async function rollOverTodos(today = todayKST()): Promise<void> {
  await query(
    `UPDATE wedding_todos SET first_date = COALESCE(first_date, date), date = $1 WHERE done = false AND date < $1`,
    [today],
  );
}

/** from~to(포함) 날짜의 할일 — viewerId가 볼 수 있는 것만(남의 비밀 할일은 빠진다). */
export async function listTodos(from: string, to: string, viewerId: number): Promise<WeddingTodo[]> {
  await rollOverTodos();
  const { rows } = await query<any>(
    `SELECT * FROM wedding_todos WHERE date >= $1 AND date <= $2 AND (NOT secret OR owner_id = $3) ORDER BY date, id`,
    [from, to, viewerId],
  );
  return rows.map(toTodo);
}

/** 남의 비밀 할일이면 true — 그 사람은 고치거나 지우거나 체크할 수 없다(존재도 모르게 404로). */
export async function isHiddenTodo(id: number, viewerId: number): Promise<boolean> {
  const { rows } = await query<{ hidden: boolean }>(
    `SELECT (secret AND owner_id IS DISTINCT FROM $2) AS hidden FROM wedding_todos WHERE id = $1`,
    [id, viewerId],
  );
  return rows[0]?.hidden === true;
}

/** 습관 전부 + from~to 사이의 체크 기록 */
export async function listHabits(from: string, to: string): Promise<WeddingHabit[]> {
  const [h, c] = await Promise.all([
    query<any>(`SELECT * FROM wedding_habits ORDER BY id`),
    query<any>(`SELECT habit_id, date FROM wedding_habit_checks WHERE date >= $1 AND date <= $2`, [from, to]),
  ]);
  const checks = new Map<number, string[]>();
  for (const r of c.rows) checks.set(r.habit_id, [...(checks.get(r.habit_id) ?? []), r.date]);
  return h.rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    weekdays: r.weekdays,
    startDate: r.start_date,
    endDate: r.end_date,
    color: r.color,
    checks: checks.get(r.id) ?? [],
  }));
}

export async function setHabitCheck(habitId: number, date: string, done: boolean): Promise<void> {
  if (done) {
    await query(
      `INSERT INTO wedding_habit_checks (habit_id, date) SELECT id, $2 FROM wedding_habits WHERE id = $1
       ON CONFLICT DO NOTHING`,
      [habitId, date],
    );
  } else {
    await query(`DELETE FROM wedding_habit_checks WHERE habit_id = $1 AND date = $2`, [habitId, date]);
  }
}

export async function setTodoDone(id: number, done: boolean, viewerId: number): Promise<boolean> {
  const { rowCount } = await query(
    `UPDATE wedding_todos SET done = $2 WHERE id = $1 AND (NOT secret OR owner_id = $3)`,
    [id, done, viewerId],
  );
  return (rowCount ?? 0) > 0;
}

// ── 잠금화면 위젯 토큰 ────────────────────────────────────────────────────

export async function getWidgetToken(memberId: number, renew = false): Promise<string> {
  if (!renew) {
    const { rows } = await query<{ widget_token: string | null }>(`SELECT widget_token FROM wedding_members WHERE id = $1`, [memberId]);
    if (rows[0]?.widget_token) return rows[0].widget_token;
  }
  const token = randomBytes(24).toString("base64url");
  await query(`UPDATE wedding_members SET widget_token = $2 WHERE id = $1`, [memberId, token]);
  return token;
}

export async function memberByWidgetToken(token: string): Promise<number | null> {
  if (!token || token.length < 20) return null;
  const { rows } = await query<{ id: number }>(`SELECT id FROM wedding_members WHERE widget_token = $1`, [token]);
  return rows[0]?.id ?? null;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** 지난달 투자·적금 기록을 이번 달 같은 날짜로 복사(이번 달에 이미 있으면 건너뜀). 말일은 그 달 마지막 날로. */
export async function copySavingsFromPrevMonth(prevMonth: string, month: string): Promise<number> {
  // 반복 기록은 이미 자동으로 이어지므로 한 번짜리 기록만 복사한다.
  const existing = (await listSavings(month)).filter((s) => s.repeat === "none");
  if (existing.length) return 0;
  const prev = (await listSavings(prevMonth)).filter((s) => s.repeat === "none");
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  for (const s of prev) {
    const day = Math.min(Number(s.spentOn.slice(8)), last);
    await query(
      `INSERT INTO wedding_savings (spent_on, owner_id, kind, name, amount, memo) VALUES ($1, $2, $3, $4, $5, $6)`,
      [`${month}-${String(day).padStart(2, "0")}`, s.ownerId, s.kind, s.name, s.amount, s.memo],
    );
  }
  return prev.length;
}

/** 지난달 수입 항목을 이번 달로 그대로 복사(이번 달에 이미 있으면 건너뜀). */
export async function copyIncomesFromPrevMonth(prevMonth: string, month: string): Promise<number> {
  const { rowCount } = await query(
    `INSERT INTO wedding_incomes (member_id, month, label, amount)
     SELECT member_id, $2, label, amount FROM wedding_incomes p
     WHERE p.month = $1 AND NOT EXISTS (SELECT 1 FROM wedding_incomes c WHERE c.month = $2)`,
    [prevMonth, month],
  );
  return rowCount ?? 0;
}

// ── 갚을 돈(상환) ──────────────────────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function listDebts(): Promise<WeddingDebt[]> {
  const [d, p] = await Promise.all([
    query<any>(`SELECT * FROM wedding_debts ORDER BY id`),
    query<any>(`SELECT * FROM wedding_debt_payments ORDER BY paid_on DESC, id DESC`),
  ]);
  return d.rows.map((r) => ({
    id: r.id,
    title: r.title,
    lender: r.lender,
    ownerId: r.owner_id,
    principal: Number(r.principal),
    memo: r.memo,
    payments: p.rows
      .filter((x) => x.debt_id === r.id)
      .map((x) => ({ id: x.id, debtId: x.debt_id, paidOn: x.paid_on, amount: Number(x.amount), memo: x.memo })),
  }));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** 같은 금액을 여러 날짜에 한 번에 입금 기록(지난 상환 채우기). 넣은 개수를 돌려준다. */
export async function addDebtPayments(debtId: number, dates: string[], amount: number, memo: string): Promise<number> {
  if (dates.length === 0) return 0;
  const { rowCount } = await query(
    `INSERT INTO wedding_debt_payments (debt_id, paid_on, amount, memo)
     SELECT $1, d, $3, $4 FROM unnest($2::text[]) AS d WHERE EXISTS (SELECT 1 FROM wedding_debts WHERE id = $1)`,
    [debtId, dates, amount, memo],
  );
  return rowCount ?? 0;
}

/** 그 달 상환 입금 합계(갚을 돈의 owner별) — 가계부 요약용 */
export async function repaymentsInMonth(month: string): Promise<{ ownerId: number | null; amount: number }[]> {
  const { rows } = await query<{ owner_id: number | null; t: string }>(
    `SELECT d.owner_id, SUM(p.amount) AS t FROM wedding_debt_payments p JOIN wedding_debts d ON d.id = p.debt_id
      WHERE p.paid_on >= $1 AND p.paid_on < $2 GROUP BY d.owner_id`,
    [`${month}-01`, `${month}-32`],
  );
  return rows.map((r) => ({ ownerId: r.owner_id, amount: Number(r.t) }));
}
