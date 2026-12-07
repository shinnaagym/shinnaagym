// /api/wedding/* 공용 응답 헬퍼(서버 전용).
import { NextResponse } from "next/server";
import { getCurrentMember } from "./auth";
import type { WeddingMember } from "./types";

export function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

/** 로그인한 구성원이 아니면 null — 호출부에서 401을 돌려준다. */
export async function apiMember(): Promise<WeddingMember | null> {
  return getCurrentMember();
}

export const UNAUTHORIZED = () => fail("로그인이 필요합니다.", 401);
