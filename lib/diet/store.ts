// 식단 플래너 DB 접근(서버 전용).
import { query } from "../db";
import { withDefaults } from "./profile";
import type { DietPlan, DietProfile } from "./types";

export interface DietClient {
  id: number;
  name: string;
  profile: DietProfile;
  createdAt: string;
  updatedAt: string;
  planCount: number;
}

export interface SavedDietPlan {
  id: number;
  clientId: number;
  plan: DietPlan;
  note: string;
  createdAt: string;
}

interface ClientRow {
  id: number;
  name: string;
  profile: unknown;
  created_at: Date;
  updated_at: Date;
  plan_count?: string | number;
}

function toClient(r: ClientRow): DietClient {
  return {
    id: r.id,
    name: r.name,
    profile: withDefaults(r.profile),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
    planCount: Number(r.plan_count ?? 0),
  };
}

export async function listDietClients(): Promise<DietClient[]> {
  const { rows } = await query<ClientRow>(
    `SELECT c.*, (SELECT COUNT(*) FROM diet_plans p WHERE p.client_id = c.id) AS plan_count
     FROM diet_clients c ORDER BY c.updated_at DESC`,
  );
  return rows.map(toClient);
}

export async function getDietClient(id: number): Promise<DietClient | null> {
  const { rows } = await query<ClientRow>(`SELECT * FROM diet_clients WHERE id = $1`, [id]);
  return rows[0] ? toClient(rows[0]) : null;
}

export async function createDietClient(profile: DietProfile): Promise<DietClient> {
  const { rows } = await query<ClientRow>(
    `INSERT INTO diet_clients (name, profile) VALUES ($1, $2) RETURNING *`,
    [profile.name, JSON.stringify(profile)],
  );
  return toClient(rows[0]);
}

export async function updateDietClient(id: number, profile: DietProfile): Promise<DietClient | null> {
  const { rows } = await query<ClientRow>(
    `UPDATE diet_clients SET name = $2, profile = $3, updated_at = now() WHERE id = $1 RETURNING *`,
    [id, profile.name, JSON.stringify(profile)],
  );
  return rows[0] ? toClient(rows[0]) : null;
}

export async function deleteDietClient(id: number): Promise<boolean> {
  const { rowCount } = await query(`DELETE FROM diet_clients WHERE id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}

interface PlanRow {
  id: number;
  client_id: number;
  plan: DietPlan;
  note: string;
  created_at: Date;
}

function toPlan(r: PlanRow): SavedDietPlan {
  return {
    id: r.id,
    clientId: r.client_id,
    plan: r.plan,
    note: r.note,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function listDietPlans(clientId: number): Promise<SavedDietPlan[]> {
  const { rows } = await query<PlanRow>(
    `SELECT * FROM diet_plans WHERE client_id = $1 ORDER BY created_at DESC`,
    [clientId],
  );
  return rows.map(toPlan);
}

export async function getDietPlan(id: number): Promise<SavedDietPlan | null> {
  const { rows } = await query<PlanRow>(`SELECT * FROM diet_plans WHERE id = $1`, [id]);
  return rows[0] ? toPlan(rows[0]) : null;
}

export async function createDietPlan(clientId: number, plan: DietPlan, note: string): Promise<SavedDietPlan> {
  const { rows } = await query<PlanRow>(
    `INSERT INTO diet_plans (client_id, plan, note) VALUES ($1, $2, $3) RETURNING *`,
    [clientId, JSON.stringify(plan), note],
  );
  await query(`UPDATE diet_clients SET updated_at = now() WHERE id = $1`, [clientId]);
  return toPlan(rows[0]);
}

export async function deleteDietPlan(id: number): Promise<boolean> {
  const { rowCount } = await query(`DELETE FROM diet_plans WHERE id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}
