import { NextRequest, NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, fail, readBody } from "@/lib/wedding/api";
import { RESOURCES, deleteRow, insertRow, updateRow } from "@/lib/wedding/resources";
import { listMembers } from "@/lib/wedding/store";

type Ctx = { params: Promise<{ resource: string }> };

async function resolve(ctx: Ctx) {
  const key = (await ctx.params).resource;
  return Object.hasOwn(RESOURCES, key) ? RESOURCES[key] : null;
}

export async function POST(req: NextRequest, ctx: Ctx) {
  if (!(await apiMember())) return UNAUTHORIZED();
  const def = await resolve(ctx);
  if (!def) return fail("없는 항목입니다.", 404);
  const ids = (await listMembers()).map((m) => m.id);
  const r = def.sanitize(await readBody(req), ids);
  if (!r.ok) return fail(r.error);
  const id = await insertRow(def.table, r.values);
  return NextResponse.json({ id }, { status: 201 });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  if (!(await apiMember())) return UNAUTHORIZED();
  const def = await resolve(ctx);
  if (!def) return fail("없는 항목입니다.", 404);
  const body = await readBody(req);
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return fail("잘못된 요청입니다.");
  const ids = (await listMembers()).map((m) => m.id);
  const r = def.sanitize(body, ids);
  if (!r.ok) return fail(r.error);
  if (!(await updateRow(def.table, id, r.values))) return fail("항목을 찾을 수 없어요.", 404);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  if (!(await apiMember())) return UNAUTHORIZED();
  const def = await resolve(ctx);
  if (!def) return fail("없는 항목입니다.", 404);
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return fail("잘못된 요청입니다.");
  await deleteRow(def.table, id);
  return NextResponse.json({ ok: true });
}
