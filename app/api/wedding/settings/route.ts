import { NextRequest, NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, fail, readBody } from "@/lib/wedding/api";
import { isDateKey } from "@/lib/wedding/dates";
import { saveSetting } from "@/lib/wedding/store";

export async function PUT(req: NextRequest) {
  if (!(await apiMember())) return UNAUTHORIZED();
  const b = await readBody(req);
  for (const [field, key] of [
    ["weddingDate", "wedding_date"],
    ["startDate", "start_date"],
  ] as const) {
    if (b[field] === undefined) continue;
    if (b[field] !== null && b[field] !== "" && !isDateKey(b[field])) return fail("날짜를 확인해주세요.");
    await saveSetting(key, (b[field] as string) || null);
  }
  if (typeof b.title === "string") await saveSetting("title", b.title.trim().slice(0, 40) || null);
  return NextResponse.json({ ok: true });
}
