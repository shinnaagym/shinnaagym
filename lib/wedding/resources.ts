// /api/wedding/[resource] 에서 쓰는 리소스별 입력 검증 + 테이블 매핑(서버 전용).
// 컬럼 이름은 전부 이 파일의 상수에서만 오므로 SQL에 그대로 넣어도 안전하다.
import { query } from "../db";
import { diffDays, isDateKey, isMonthKey, isTime, todayKST } from "./dates";
import { BUDGET_CATEGORIES, DATE_ACCOUNT_CATEGORY, EXPENSE_CATEGORIES, FIXED_CATEGORIES, REPEAT_LABELS, SAVING_KIND_LABELS, SAVING_REPEAT_LABELS } from "./types";

type Values = Record<string, string | number | boolean | null>;
type Body = Record<string, unknown>;
type Result = { ok: true; values: Values } | { ok: false; error: string };

const MAX_AMOUNT = 1_000_000_000_000; // 1조

function text(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function amount(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > MAX_AMOUNT) return null;
  return Math.round(n);
}

function color(v: unknown): string | null {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;
}

function oneOf(v: unknown, list: string[], fallback: string): string {
  return typeof v === "string" && list.includes(v) ? v : fallback;
}

/** owner: 숫자(구성원 id) 또는 null(우리). 존재하지 않는 구성원이면 undefined. */
function owner(v: unknown, memberIds: number[]): number | null | undefined {
  if (v === null || v === undefined || v === "" || v === "us") return null;
  const n = Number(v);
  return memberIds.includes(n) ? n : undefined;
}

interface ResourceDef {
  table: string;
  /** meId: 저장하는 사람(비밀 할일처럼 본인 것으로 고정해야 할 때 쓴다). */
  sanitize(body: Body, memberIds: number[], meId?: number): Result;
}

export const RESOURCES: Record<string, ResourceDef> = {
  events: {
    table: "wedding_events",
    sanitize(b, ids) {
      const title = text(b.title, 100);
      if (!title) return { ok: false, error: "제목을 입력해주세요." };
      const ownerId = owner(b.ownerId, ids);
      if (ownerId === undefined) return { ok: false, error: "대상을 다시 선택해주세요." };
      if (!isDateKey(b.startDate) || !isDateKey(b.endDate)) return { ok: false, error: "날짜를 확인해주세요." };
      const allDay = b.allDay === true;
      const startTime = allDay ? null : isTime(b.startTime) ? b.startTime : null;
      const endTime = allDay ? null : isTime(b.endTime) ? b.endTime : null;
      if (!allDay && (!startTime || !endTime)) return { ok: false, error: "시간을 확인해주세요." };
      const start = `${b.startDate} ${startTime ?? ""}`;
      const end = `${b.endDate} ${endTime ?? ""}`;
      if (end < start) return { ok: false, error: "종료가 시작보다 빠를 수 없어요." };
      return {
        ok: true,
        values: {
          title,
          owner_id: ownerId,
          all_day: allDay,
          start_date: b.startDate,
          start_time: startTime,
          end_date: b.endDate,
          end_time: endTime,
          // 음력 일정은 반복 없음/매년만 의미가 있다.
          repeat: b.lunar === true ? (b.repeat === "yearly" ? "yearly" : "none") : oneOf(b.repeat, Object.keys(REPEAT_LABELS), "none"),
          lunar: b.lunar === true,
          color: color(b.color),
          memo: text(b.memo, 1000),
        },
      };
    },
  },
  ddays: {
    table: "wedding_ddays",
    sanitize(b) {
      const title = text(b.title, 60);
      if (!title) return { ok: false, error: "이름을 입력해주세요." };
      if (!isDateKey(b.date)) return { ok: false, error: "날짜를 확인해주세요." };
      return {
        ok: true,
        values: {
          title,
          date: b.date,
          emoji: text(b.emoji, 8),
          color: color(b.color) ?? "#ffb547",
          pinned: b.pinned === true,
          yearly: b.yearly === true,
        },
      };
    },
  },
  incomes: {
    table: "wedding_incomes",
    sanitize(b, ids) {
      const memberId = Number(b.memberId);
      if (!ids.includes(memberId)) return { ok: false, error: "누구의 수입인지 선택해주세요." };
      if (!isMonthKey(b.month)) return { ok: false, error: "월을 확인해주세요." };
      const a = amount(b.amount);
      if (a === null) return { ok: false, error: "금액을 확인해주세요." };
      return { ok: true, values: { member_id: memberId, month: b.month, label: text(b.label, 40) || "월급", amount: a } };
    },
  },
  fixed: {
    table: "wedding_fixed_costs",
    sanitize(b, ids) {
      const name = text(b.name, 60);
      if (!name) return { ok: false, error: "항목 이름을 입력해주세요." };
      const ownerId = owner(b.ownerId, ids);
      if (ownerId === undefined) return { ok: false, error: "대상을 다시 선택해주세요." };
      const a = amount(b.amount);
      if (a === null) return { ok: false, error: "금액을 확인해주세요." };
      if (b.category === DATE_ACCOUNT_CATEGORY && ownerId === null) {
        return { ok: false, error: "데이트 통장에 누가 넣는지 선택해주세요." };
      }
      const day = Number(b.payDay);
      return {
        ok: true,
        values: {
          owner_id: ownerId,
          name,
          category: oneOf(b.category, FIXED_CATEGORIES, "기타"),
          amount: a,
          pay_day: Number.isInteger(day) && day >= 1 && day <= 31 ? day : null,
          active: b.active !== false,
          start_month: isMonthKey(b.startMonth) ? b.startMonth : todayKST().slice(0, 7),
          memo: text(b.memo, 300),
        },
      };
    },
  },
  expenses: {
    table: "wedding_expenses",
    sanitize(b, ids) {
      if (!isDateKey(b.spentOn)) return { ok: false, error: "날짜를 확인해주세요." };
      const ownerId = owner(b.ownerId, ids);
      if (ownerId === undefined) return { ok: false, error: "대상을 다시 선택해주세요." };
      const a = amount(b.amount);
      if (!a) return { ok: false, error: "금액을 입력해주세요." };
      return {
        ok: true,
        values: {
          spent_on: b.spentOn,
          owner_id: ownerId,
          category: oneOf(b.category, EXPENSE_CATEGORIES, "기타"),
          amount: a,
          memo: text(b.memo, 300),
        },
      };
    },
  },
  savings: {
    table: "wedding_savings",
    sanitize(b, ids) {
      if (!isDateKey(b.spentOn)) return { ok: false, error: "날짜를 확인해주세요." };
      const ownerId = owner(b.ownerId, ids);
      if (ownerId === undefined) return { ok: false, error: "대상을 다시 선택해주세요." };
      const name = text(b.name, 60);
      if (!name) return { ok: false, error: "상품·종목 이름을 입력해주세요." };
      const a = amount(b.amount);
      if (!a) return { ok: false, error: "금액을 입력해주세요." };
      const repeat = oneOf(b.repeat, Object.keys(SAVING_REPEAT_LABELS), "none");
      return {
        ok: true,
        values: {
          spent_on: b.spentOn,
          owner_id: ownerId,
          kind: oneOf(b.kind, Object.keys(SAVING_KIND_LABELS), "saving"),
          name,
          amount: a,
          memo: text(b.memo, 300),
          repeat,
          // 끝나는 날은 반복일 때만, 첫 회차 이후여야 의미가 있다.
          repeat_end: repeat !== "none" && isDateKey(b.repeatEnd) && b.repeatEnd >= b.spentOn ? b.repeatEnd : null,
        },
      };
    },
  },
  budget: {
    table: "wedding_budget_items",
    sanitize(b) {
      const item = text(b.item, 80);
      if (!item) return { ok: false, error: "항목 이름을 입력해주세요." };
      const budget = amount(b.budget);
      const actual = amount(b.actual);
      if (budget === null || actual === null) return { ok: false, error: "금액을 확인해주세요." };
      return {
        ok: true,
        values: {
          category: oneOf(b.category, BUDGET_CATEGORIES, "기타"),
          item,
          budget,
          actual,
          paid: b.paid === true,
          due_date: isDateKey(b.dueDate) ? b.dueDate : null,
          memo: text(b.memo, 500),
        },
      };
    },
  },
};

/** 여행 id: 양의 정수(실제 존재 여부는 FK가 막는다). */
function tripId(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

Object.assign(RESOURCES, {
  trips: {
    table: "wedding_trips",
    sanitize(b) {
      const title = text(b.title, 60);
      if (!title) return { ok: false, error: "여행 이름을 입력해주세요." };
      if (!isDateKey(b.startDate) || !isDateKey(b.endDate)) return { ok: false, error: "여행 날짜를 확인해주세요." };
      if (b.endDate < b.startDate) return { ok: false, error: "끝나는 날이 시작하는 날보다 빨라요." };
      if (diffDays(b.startDate, b.endDate) > 60) return { ok: false, error: "여행 기간은 60일까지 정할 수 있어요." };
      return {
        ok: true,
        values: { title, destination: text(b.destination, 60), start_date: b.startDate, end_date: b.endDate, memo: text(b.memo, 1000) },
      };
    },
  },
  "trip-plans": {
    table: "wedding_trip_plans",
    sanitize(b) {
      const trip = tripId(b.tripId);
      if (!trip) return { ok: false, error: "여행을 다시 선택해주세요." };
      if (!isDateKey(b.day)) return { ok: false, error: "날짜를 골라주세요." };
      const title = text(b.title, 100);
      if (!title) return { ok: false, error: "무엇을 할지 입력해주세요." };
      return {
        ok: true,
        values: {
          trip_id: trip,
          day: b.day,
          time: isTime(b.time) ? b.time : null,
          title,
          place: text(b.place, 100),
          memo: text(b.memo, 1000),
        },
      };
    },
  },
  "trip-items": {
    table: "wedding_trip_items",
    sanitize(b, ids) {
      const trip = tripId(b.tripId);
      if (!trip) return { ok: false, error: "여행을 다시 선택해주세요." };
      const name = text(b.name, 60);
      if (!name) return { ok: false, error: "준비물 이름을 입력해주세요." };
      const ownerId = owner(b.ownerId, ids);
      if (ownerId === undefined) return { ok: false, error: "누가 챙길지 다시 선택해주세요." };
      return { ok: true, values: { trip_id: trip, name, owner_id: ownerId, checked: b.checked === true } };
    },
  },
} satisfies Record<string, ResourceDef>);

Object.assign(RESOURCES, {
  todos: {
    table: "wedding_todos",
    sanitize(b, ids, meId) {
      const title = text(b.title, 100);
      if (!title) return { ok: false, error: "할일을 입력해주세요." };
      // 비밀 할일은 항상 만든 사람 본인 것(상대·우리 할일로는 숨길 수 없다).
      const secret = b.secret === true && meId !== undefined;
      const ownerId = secret ? meId : owner(b.ownerId, ids);
      if (ownerId === undefined) return { ok: false, error: "대상을 다시 선택해주세요." };
      if (!isDateKey(b.date)) return { ok: false, error: "날짜를 확인해주세요." };
      return {
        ok: true,
        values: {
          owner_id: ownerId,
          title,
          date: b.date,
          done: b.done === true,
          color: color(b.color),
          memo: text(b.memo, 1000),
          // 미뤄진 할일을 고쳐도 '언제부터 미뤘는지'는 남긴다(날짜를 그 이전으로 바꾸면 지움).
          first_date: isDateKey(b.firstDate) && b.firstDate < b.date ? b.firstDate : null,
          secret,
        },
      };
    },
  },
  habits: {
    table: "wedding_habits",
    sanitize(b, ids) {
      const title = text(b.title, 100);
      if (!title) return { ok: false, error: "습관 이름을 입력해주세요." };
      const ownerId = owner(b.ownerId, ids);
      if (ownerId === undefined) return { ok: false, error: "대상을 다시 선택해주세요." };
      const weekdays = [...new Set(String(b.weekdays ?? "").replace(/[^0-6]/g, "").split(""))].sort().join("");
      if (!weekdays) return { ok: false, error: "하는 요일을 하나 이상 골라주세요." };
      if (!isDateKey(b.startDate)) return { ok: false, error: "시작 날짜를 확인해주세요." };
      const endDate = isDateKey(b.endDate) ? b.endDate : null;
      if (endDate && endDate < b.startDate) return { ok: false, error: "끝나는 날이 시작하는 날보다 빨라요." };
      return {
        ok: true,
        values: { owner_id: ownerId, title, weekdays, start_date: b.startDate, end_date: endDate, color: color(b.color) },
      };
    },
  },
} satisfies Record<string, ResourceDef>);

Object.assign(RESOURCES, {
  debts: {
    table: "wedding_debts",
    sanitize(b, ids) {
      const title = text(b.title, 60);
      if (!title) return { ok: false, error: "무슨 돈인지 이름을 적어주세요." };
      const principal = amount(b.principal);
      if (!principal) return { ok: false, error: "빌린 금액을 입력해주세요." };
      const ownerId = owner(b.ownerId, ids);
      if (ownerId === undefined) return { ok: false, error: "누가 갚는지 다시 선택해주세요." };
      return { ok: true, values: { title, lender: text(b.lender, 30), owner_id: ownerId, principal, memo: text(b.memo, 500) } };
    },
  },
  "debt-payments": {
    table: "wedding_debt_payments",
    sanitize(b) {
      const debt = Number(b.debtId);
      if (!Number.isInteger(debt) || debt <= 0) return { ok: false, error: "어떤 돈을 갚았는지 다시 선택해주세요." };
      if (!isDateKey(b.paidOn)) return { ok: false, error: "날짜를 확인해주세요." };
      const a = amount(b.amount);
      if (!a) return { ok: false, error: "금액을 입력해주세요." };
      return { ok: true, values: { debt_id: debt, paid_on: b.paidOn, amount: a, memo: text(b.memo, 300) } };
    },
  },
} satisfies Record<string, ResourceDef>);

export async function insertRow(table: string, values: Values): Promise<number> {
  const cols = Object.keys(values);
  const { rows } = await query<{ id: number }>(
    `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
    cols.map((c) => values[c]),
  );
  return rows[0].id;
}

export async function updateRow(table: string, id: number, values: Values): Promise<boolean> {
  const cols = Object.keys(values);
  const { rowCount } = await query(
    `UPDATE ${table} SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")} WHERE id = $1`,
    [id, ...cols.map((c) => values[c])],
  );
  return (rowCount ?? 0) > 0;
}

export async function deleteRow(table: string, id: number): Promise<boolean> {
  const { rowCount } = await query(`DELETE FROM ${table} WHERE id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}
