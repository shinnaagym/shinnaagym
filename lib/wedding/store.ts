// 결혼 준비 사이트 DB 접근(서버 전용).
import { randomBytes } from "crypto";
import { query } from "../db";
import { hashPassword, toMember } from "./auth";
import {
  MEMBER_COLORS,
  type RepeatRule,
  type WeddingBudgetItem,
  type WeddingDday,
  type WeddingEvent,
  type WeddingExpense,
  type WeddingFixedCost,
  type WeddingInvite,
  type WeddingIncome,
  type WeddingMember,
  type WeddingSettings,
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
    title: map.get("title") || "우리의 결혼 준비",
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
/* eslint-enable @typescript-eslint/no-explicit-any */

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
