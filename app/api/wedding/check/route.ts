import { NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, fail, readBody } from "@/lib/wedding/api";
import { isDateKey } from "@/lib/wedding/dates";
import { setHabitCheck, setTodoDone } from "@/lib/wedding/store";

/** 할일 완료 / 습관 체크를 한 번에 켜고 끈다. { kind: "todo"|"habit", id, date?, done } */
export async function POST(req: Request) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const b = await readBody(req);
  const id = Number(b.id);
  if (!Number.isInteger(id) || id <= 0) return fail("잘못된 요청입니다.");
  const done = b.done === true;
  if (b.kind === "todo") {
    if (!(await setTodoDone(id, done, me.id))) return fail("할일을 찾을 수 없어요.", 404);
  } else if (b.kind === "habit") {
    if (!isDateKey(b.date)) return fail("날짜를 확인해주세요.");
    await setHabitCheck(id, b.date, done);
  } else {
    return fail("잘못된 요청입니다.");
  }
  return NextResponse.json({ ok: true });
}
