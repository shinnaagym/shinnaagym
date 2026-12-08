import { query } from "./db";
import type { FixedCostRow } from "./db";

export async function listFixedCosts(): Promise<FixedCostRow[]> {
  const { rows } = await query<FixedCostRow>(`SELECT * FROM fixed_costs ORDER BY id ASC`);
  return rows;
}

export async function createFixedCost(name: string, amount: number): Promise<FixedCostRow> {
  const { rows } = await query<FixedCostRow>(
    `INSERT INTO fixed_costs (name, amount) VALUES ($1, $2) RETURNING *`,
    [name, amount],
  );
  return rows[0];
}

export async function updateFixedCost(
  id: number,
  input: { name?: string; amount?: number; active?: boolean },
): Promise<FixedCostRow | null> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  if (input.name !== undefined) {
    fields.push(`name = $${++i}`);
    values.push(input.name);
  }
  if (input.amount !== undefined) {
    fields.push(`amount = $${++i}`);
    values.push(input.amount);
  }
  if (input.active !== undefined) {
    fields.push(`active = $${++i}`);
    values.push(input.active);
  }
  if (fields.length === 0) return null;
  const { rows } = await query<FixedCostRow>(
    `UPDATE fixed_costs SET ${fields.join(", ")} WHERE id = $1 RETURNING *`,
    [id, ...values],
  );
  return rows[0] ?? null;
}

export async function deleteFixedCost(id: number): Promise<void> {
  await query(`DELETE FROM fixed_costs WHERE id = $1`, [id]);
}

/**
 * 가계부를 열 때마다 호출돼, 활성화된 고정비 중 이번 달에 아직 지출로
 * 만들어지지 않은(그리고 이번 달에 일부러 지운 적도 없는) 항목을 지출
 * 목록에 자동으로 추가한다. expenses.fixed_cost_id + (fixed_cost_id,
 * year_month) 부분 유니크 인덱스로 중복 생성을 막고, fixed_cost_skips로
 * "이번 달은 지웠다"는 기록을 남겨 다시 열어도 되살아나지 않게 한다.
 */
export async function ensureFixedCostExpenses(yearMonth: string): Promise<void> {
  const active = (await query<FixedCostRow>(`SELECT * FROM fixed_costs WHERE active = true`)).rows;
  if (active.length === 0) return;

  const [skipped, existing] = await Promise.all([
    query<{ fixed_cost_id: number }>(
      `SELECT fixed_cost_id FROM fixed_cost_skips WHERE year_month = $1`,
      [yearMonth],
    ),
    query<{ fixed_cost_id: number }>(
      `SELECT fixed_cost_id FROM expenses WHERE year_month = $1 AND fixed_cost_id IS NOT NULL`,
      [yearMonth],
    ),
  ]);
  const skippedIds = new Set(skipped.rows.map((r) => r.fixed_cost_id));
  const existingIds = new Set(existing.rows.map((r) => r.fixed_cost_id));

  for (const fc of active) {
    if (skippedIds.has(fc.id) || existingIds.has(fc.id)) continue;
    await query(
      `INSERT INTO expenses (year_month, item, amount, quantity, note, fixed_cost_id)
       VALUES ($1, $2, $3, 1, '고정비 자동 추가', $4)
       ON CONFLICT DO NOTHING`,
      [yearMonth, fc.name, fc.amount, fc.id],
    );
  }
}

/** 자동 생성된 고정비 지출을 지웠을 때, 그 달엔 다시 생기지 않도록 기록한다.
    되돌리기(undo)에서 이 한 건만 정확히 지울 수 있도록 id를 돌려준다. */
export async function skipFixedCostForMonth(
  fixedCostId: number,
  yearMonth: string,
): Promise<{ id: number }> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO fixed_cost_skips (fixed_cost_id, year_month) VALUES ($1, $2)
     ON CONFLICT (fixed_cost_id, year_month) DO UPDATE SET fixed_cost_id = EXCLUDED.fixed_cost_id
     RETURNING id`,
    [fixedCostId, yearMonth],
  );
  return rows[0];
}
