import { NextRequest, NextResponse, after } from "next/server";
import { UNAUTHORIZED, apiMember, fail, readBody } from "@/lib/wedding/api";
import { sendToMembers } from "@/lib/wedding/push";
import { activityMessage } from "@/lib/wedding/reminders";
import { RESOURCES, deleteRow, insertRow, updateRow } from "@/lib/wedding/resources";
import { isHiddenTodo, listMembers } from "@/lib/wedding/store";

type Ctx = { params: Promise<{ resource: string }> };

async function resolve(ctx: Ctx) {
  const key = (await ctx.params).resource;
  return Object.hasOwn(RESOURCES, key) ? RESOURCES[key] : null;
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const def = await resolve(ctx);
  if (!def) return fail("없는 항목입니다.", 404);
  const ids = (await listMembers()).map((m) => m.id);
  const r = def.sanitize(await readBody(req), ids, me.id);
  if (!r.ok) return fail(r.error);
  const id = await insertRow(def.table, r.values);
  // 응답을 보낸 뒤 상대방 휴대폰으로 알림(실패해도 저장에는 영향 없음).
  const msg = activityMessage((await ctx.params).resource, r.values, me.name);
  const others = ids.filter((x) => x !== me.id);
  if (msg && others.length > 0) {
    after(() =>
      sendToMembers(others, { ...msg, tag: `activity-${id}` }, "activity").catch((e) =>
        console.error("[wedding push] activity", e),
      ),
    );
  }
  return NextResponse.json({ id }, { status: 201 });
}

/** 남의 비밀 할일은 없는 것처럼 다룬다. */
async function hidden(resource: string, id: number, meId: number) {
  return resource === "todos" && (await isHiddenTodo(id, meId));
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const def = await resolve(ctx);
  if (!def) return fail("없는 항목입니다.", 404);
  const body = await readBody(req);
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return fail("잘못된 요청입니다.");
  if (await hidden((await ctx.params).resource, id, me.id)) return fail("항목을 찾을 수 없어요.", 404);
  const ids = (await listMembers()).map((m) => m.id);
  const r = def.sanitize(body, ids, me.id);
  if (!r.ok) return fail(r.error);
  if (!(await updateRow(def.table, id, r.values))) return fail("항목을 찾을 수 없어요.", 404);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const def = await resolve(ctx);
  if (!def) return fail("없는 항목입니다.", 404);
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return fail("잘못된 요청입니다.");
  if (await hidden((await ctx.params).resource, id, me.id)) return fail("항목을 찾을 수 없어요.", 404);
  await deleteRow(def.table, id);
  return NextResponse.json({ ok: true });
}
