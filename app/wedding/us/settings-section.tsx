"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MEMBER_COLORS, type WeddingInvite, type WeddingMember, type WeddingSettings } from "@/lib/wedding/types";
import { ErrorText, api, inputCls, useMutate } from "../ui";
import { PushCard } from "./push-card";
import { WidgetCard } from "./widget-card";

interface Props {
  me: WeddingMember;
  members: WeddingMember[];
  invites: WeddingInvite[];
  settings: WeddingSettings;
  origin: string;
}

function Card({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 rounded-3xl bg-[#f6f7f9] p-5">
      <h2 className="mb-3 text-[16px] font-bold">{title}</h2>
      {children}
    </section>
  );
}

const smallBtn = "rounded-xl bg-[#ffb547] px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-50";

export function SettingsSection({ me, members, invites, settings, origin }: Props) {
  const router = useRouter();
  const { busy, error, run } = useMutate();
  const [copied, setCopied] = useState("");
  const [weddingDate, setWeddingDate] = useState(settings.weddingDate ?? "");
  const [startDate, setStartDate] = useState(settings.startDate ?? "");
  const [name, setName] = useState(me.name);
  const [password, setPassword] = useState("");
  const [saved, setSaved] = useState("");

  async function copy(token: string) {
    const url = `${origin}/wedding/invite/${token}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "종수진♥️ 초대장 💌", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(token);
    } catch {
      /* 사용자가 공유를 취소한 경우 */
    }
  }

  function flash(msg: string) {
    setSaved(msg);
    setTimeout(() => setSaved(""), 2000);
  }

  return (
    <>
      <div className="space-y-4 px-5 pb-28 pt-10">
        <h2 className="px-1 text-[18px] font-bold">설정</h2>
        <Card id="dates" title="💒 우리의 날짜">
          <label className="mb-1 block text-[13px] text-[#888]">결혼식 날짜</label>
          <input type="date" className={`${inputCls} bg-white`} value={weddingDate} onChange={(e) => setWeddingDate(e.target.value)} />
          <label className="mb-1 mt-3 block text-[13px] text-[#888]">처음 만난 날 (D+ 계산)</label>
          <input type="date" className={`${inputCls} bg-white`} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              disabled={busy}
              className={smallBtn}
              onClick={async () => {
                if (await run(() => api("PUT", "/api/wedding/settings", { weddingDate, startDate }))) flash("날짜를 저장했어요");
              }}
            >
              저장
            </button>
          </div>
        </Card>

        <Card title="👫 함께하는 사람">
          <ul className="space-y-2">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between rounded-2xl bg-white px-4 py-3">
                <span className="flex items-center gap-2 text-[15px]">
                  <span className="h-3.5 w-3.5 rounded-full" style={{ background: m.color }} />
                  {m.name}
                  {m.id === me.id && <span className="text-[12px] text-[#999]">(나)</span>}
                  {m.isOwner && <span className="rounded-full bg-[#fff1dc] px-2 py-0.5 text-[11px] text-[#c27b17]">개설자</span>}
                </span>
                <span className="flex shrink-0 items-center gap-3">
                {(me.isOwner || m.id === me.id) && (
                  <button
                    type="button"
                    disabled={busy}
                    className="text-[13px] font-semibold text-[#ff9f1c]"
                    onClick={() =>
                      run(async () => {
                        const { token } = await api<{ token: string }>("POST", "/api/wedding/invites", { memberId: m.id });
                        await copy(token);
                      })
                    }
                  >
                    🔑 로그인 링크
                  </button>
                )}
                {me.isOwner && m.id !== me.id && (
                  <button
                    type="button"
                    className="text-[13px] text-[#e2553f]"
                    onClick={() => {
                      if (confirm(`${m.name}님을 내보낼까요? 더 이상 이 공간을 볼 수 없어요.`)) {
                        run(() => api("DELETE", "/api/wedding/members", { id: m.id }));
                      }
                    }}
                  >
                    내보내기
                  </button>
                )}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 rounded-2xl border border-dashed border-[#ffc466] bg-white p-4">
            <p className="text-[14px] leading-relaxed text-[#666]">
              초대 링크를 받은 사람만 가입할 수 있어요. 링크로 한 번 들어오면 그 기기에서는 <b>비밀번호 없이</b> 계속
              들어와요. 링크는 한 번만 쓸 수 있고 7일 뒤 만료돼요.
              <br />
              <span className="text-[13px] text-[#999]">
                새 휴대폰·PC에서 들어가야 할 땐 이름 옆 <b>🔑 로그인 링크</b>를 보내면 바로 들어와요.
              </span>
            </p>
            <button
              type="button"
              disabled={busy}
              className={`${smallBtn} mt-3 w-full`}
              onClick={() =>
                run(async () => {
                  const { token } = await api<{ token: string }>("POST", "/api/wedding/invites");
                  await copy(token);
                })
              }
            >
              💌 초대 링크 만들기
            </button>
            {invites.length > 0 && (
              <ul className="mt-3 space-y-2">
                {invites.map((i) => (
                  <li key={i.token} className="flex items-center gap-2 text-[13px]">
                    <span className="shrink-0 text-[12px] text-[#999]">{i.memberName ? `🔑 ${i.memberName}` : "💌 초대"}</span>
                    <code className="min-w-0 flex-1 truncate rounded-lg bg-[#f3f4f6] px-2 py-1.5 text-[#666]">
                      {origin}/wedding/invite/{i.token}
                    </code>
                    <button type="button" className="shrink-0 font-semibold text-[#ff9f1c]" onClick={() => copy(i.token)}>
                      {copied === i.token ? "복사됨" : "복사"}
                    </button>
                    <button
                      type="button"
                      className="shrink-0 text-[#999]"
                      onClick={() => run(() => api("DELETE", "/api/wedding/invites", { token: i.token }))}
                    >
                      취소
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <PushCard />

        <WidgetCard origin={origin} />

        <Card title="🙂 내 정보">
          <label className="mb-1 block text-[13px] text-[#888]">이름 (로그인할 때 써요)</label>
          <input className={`${inputCls} bg-white`} value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          <label className="mb-1 mt-3 block text-[13px] text-[#888]">내 색상</label>
          <div className="flex gap-2">
            {MEMBER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`색 ${c}`}
                onClick={() => run(() => api("PUT", "/api/wedding/members", { color: c }))}
                className={`h-9 w-9 rounded-full ${me.color === c ? "ring-2 ring-offset-2 ring-[#333]" : ""}`}
                style={{ background: c }}
              />
            ))}
          </div>
          <label className="mb-1 mt-3 block text-[13px] text-[#888]">비밀번호 (선택 · 정해두면 이름+비밀번호로도 로그인)</label>
          <input
            type="password"
            autoComplete="new-password"
            className={`${inputCls} bg-white`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              disabled={busy || !name.trim()}
              className={smallBtn}
              onClick={async () => {
                if (await run(() => api("PUT", "/api/wedding/members", { name, password: password || undefined }))) {
                  setPassword("");
                  flash("내 정보를 저장했어요");
                }
              }}
            >
              저장
            </button>
          </div>
        </Card>

        <ErrorText>{error}</ErrorText>
        {saved && <p className="text-center text-[14px] text-[#2f9e55]">{saved}</p>}

        <button
          type="button"
          className="w-full py-3 text-[15px] text-[#999]"
          onClick={async () => {
            await api("POST", "/api/wedding/auth", { action: "logout" });
            router.replace("/wedding/login");
            router.refresh();
          }}
        >
          로그아웃
        </button>
      </div>
    </>
  );
}
