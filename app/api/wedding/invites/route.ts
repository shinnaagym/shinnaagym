import { NextRequest, NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, readBody } from "@/lib/wedding/api";
import { createInvite, deleteInvite } from "@/lib/wedding/store";

export async function POST() {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const token = await createInvite(me.id);
  return NextResponse.json({ token }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  if (!(await apiMember())) return UNAUTHORIZED();
  const { token } = await readBody(req);
  if (typeof token === "string") await deleteInvite(token);
  return NextResponse.json({ ok: true });
}
