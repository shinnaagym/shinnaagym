import { NextRequest, NextResponse } from "next/server";
import { checkAdminPassword } from "@/lib/auth";
import { checkLoginLock, clearLoginAttempts, getClientIp, recordFailedLogin } from "@/lib/login-rate-limit";
import { fail, readBody } from "@/lib/wedding/api";
import { clearWeddingSession, setWeddingSession, verifyPassword } from "@/lib/wedding/auth";
import {
  claimInvite,
  claimLoginLink,
  createFirstOwner,
  createMember,
  findMemberForLogin,
  markInviteUsedBy,
  releaseInvite,
} from "@/lib/wedding/store";

function validName(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length >= 1 && s.length <= 20 ? s : null;
}

/** 비밀번호는 선택 — 비워두면 "" (링크로만 입장). 입력했다면 4자 이상. */
function validPassword(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return "";
  return typeof v === "string" && v.length >= 4 && v.length <= 100 ? v : null;
}

export async function POST(req: NextRequest) {
  const body = await readBody(req);
  const action = body.action;

  if (action === "logout") {
    await clearWeddingSession();
    return NextResponse.json({ ok: true });
  }

  const ip = getClientIp(req);
  const lock = await checkLoginLock(ip, "wedding");
  if (lock.locked) {
    const minutes = Math.ceil((lock.retryAfterSeconds ?? 0) / 60);
    return fail(`시도가 너무 많아 잠시 잠겼어요. ${minutes}분 후 다시 시도해주세요.`, 429);
  }

  const name = validName(body.name);
  const password = validPassword(body.password);

  if (action === "relogin") {
    const token = typeof body.token === "string" ? body.token : "";
    const id = token ? await claimLoginLink(token) : null;
    if (!id) {
      await recordFailedLogin(ip, "wedding");
      return fail("링크가 만료되었거나 이미 사용되었어요.", 410);
    }
    await clearLoginAttempts(ip, "wedding");
    await setWeddingSession(id);
    return NextResponse.json({ ok: true });
  }

  if (action === "login") {
    const found = name && typeof body.password === "string" ? await findMemberForLogin(name) : null;
    if (!found || !verifyPassword(String(body.password), found.password_hash)) {
      await recordFailedLogin(ip, "wedding");
      return fail("이름 또는 비밀번호가 맞지 않아요.", 401);
    }
    await clearLoginAttempts(ip, "wedding");
    await setWeddingSession(found.id);
    return NextResponse.json({ ok: true });
  }

  if (!name) return fail("이름을 1~20자로 입력해주세요.");
  if (password === null) return fail("비밀번호는 4자 이상으로 정해주세요(비워둬도 돼요).");

  if (action === "setup") {
    // 최초 개설은 사이트 관리자 비밀번호를 아는 사람만 — 아무나 첫 주인이 되는 걸 막는다.
    if (typeof body.adminPassword !== "string" || !checkAdminPassword(body.adminPassword)) {
      await recordFailedLogin(ip, "wedding");
      return fail("개설 비밀번호가 맞지 않아요.", 401);
    }
    const id = await createFirstOwner(name, password);
    if (!id) return fail("이미 개설된 공간이에요. 로그인해주세요.", 409);
    await clearLoginAttempts(ip, "wedding");
    await setWeddingSession(id);
    return NextResponse.json({ ok: true });
  }

  if (action === "join") {
    const token = typeof body.token === "string" ? body.token : "";
    if (!token || !(await claimInvite(token))) {
      await recordFailedLogin(ip, "wedding");
      return fail("초대 링크가 만료되었거나 이미 사용되었어요.", 410);
    }
    const id = await createMember(name, password, false);
    if (!id) {
      await releaseInvite(token);
      return fail("이미 같은 이름의 구성원이 있어요. 다른 이름을 써주세요.", 409);
    }
    await markInviteUsedBy(token, id);
    await setWeddingSession(id);
    return NextResponse.json({ ok: true });
  }

  return fail("잘못된 요청입니다.");
}
