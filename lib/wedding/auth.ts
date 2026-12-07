// 결혼 준비 사이트(/wedding) 로그인 — 관리자 세션과 완전히 분리된, 초대받은
// 구성원 개인 계정 기반 세션이다. 서버 전용.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { query } from "../db";
import type { WeddingMember } from "./types";

export const WEDDING_SESSION_COOKIE = "wedding_session";
// 링크로 한 번 들어오면 비밀번호 없이 계속 쓰도록 브라우저가 허용하는 최대치(400일)로 둔다.
const SESSION_TTL_MS = 400 * 24 * 60 * 60 * 1000;

function secret(): string {
  return process.env.ADMIN_SESSION_SECRET || "dev-only-insecure-secret-change-me";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(`wedding:${payload}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** 비밀번호를 정하지 않은 구성원은 빈 문자열로 저장한다(이름+비밀번호 로그인 불가, 링크로만 입장). */
export function hashPassword(password: string): string {
  if (!password) return "";
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  return safeEqual(scryptSync(password, salt, 64).toString("hex"), hash);
}

export async function setWeddingSession(memberId: number): Promise<void> {
  const expires = Date.now() + SESSION_TTL_MS;
  const token = `${memberId}.${expires}.${sign(`${memberId}:${expires}`)}`;
  const store = await cookies();
  store.set(WEDDING_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function clearWeddingSession(): Promise<void> {
  const store = await cookies();
  store.delete(WEDDING_SESSION_COOKIE);
}

function parseToken(token: string | undefined): number | null {
  if (!token) return null;
  const [idStr, expStr, sig] = token.split(".");
  const id = Number(idStr);
  const exp = Number(expStr);
  if (!Number.isInteger(id) || !Number.isFinite(exp) || Date.now() > exp || !sig) return null;
  return safeEqual(sig, sign(`${idStr}:${expStr}`)) ? id : null;
}

interface MemberRow {
  id: number;
  name: string;
  color: string;
  is_owner: boolean;
}

export function toMember(r: MemberRow): WeddingMember {
  return { id: r.id, name: r.name, color: r.color, isOwner: r.is_owner };
}

/** 쿠키 서명뿐 아니라 DB에 구성원이 아직 남아있는지도 확인한다(내보낸 사람은 즉시 차단). */
export async function getCurrentMember(): Promise<WeddingMember | null> {
  const store = await cookies();
  const id = parseToken(store.get(WEDDING_SESSION_COOKIE)?.value);
  if (!id) return null;
  const { rows } = await query<MemberRow>(
    `SELECT id, name, color, is_owner FROM wedding_members WHERE id = $1`,
    [id],
  );
  return rows[0] ? toMember(rows[0]) : null;
}

export async function requireMemberPage(): Promise<WeddingMember> {
  const me = await getCurrentMember();
  if (!me) redirect("/wedding/login");
  return me;
}
