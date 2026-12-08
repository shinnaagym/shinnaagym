"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorText, PrimaryButton, api, inputCls } from "../ui";

type Mode = "login" | "setup" | "join" | "relogin";

const COPY: Record<Mode, { title: string; desc: string; button: string }> = {
  login: {
    title: "다시 만나서 반가워요",
    desc: "비밀번호를 정해뒀다면 이름과 비밀번호로 들어와요. 정하지 않았다면 상대방에게 '로그인 링크'를 받아 열면 바로 들어올 수 있어요.",
    button: "들어가기",
  },
  setup: {
    title: "우리만의 공간 만들기",
    desc: "처음 한 번만 개설해요. 개설한 뒤 상대방에게 초대 링크를 보내면 둘만 볼 수 있어요. 이 기기에서는 다음부터 비밀번호 없이 바로 들어와요.",
    button: "공간 만들기",
  },
  join: {
    title: "초대장이 도착했어요 💌",
    desc: "이름만 정하면 끝! 이 기기에서는 다음부터 비밀번호 없이 바로 들어와요.",
    button: "함께하기",
  },
  relogin: { title: "로그인 링크가 도착했어요 🔑", desc: "버튼 한 번이면 바로 들어가요.", button: "들어가기" },
};

export function AuthForm({ mode, token, memberName }: { mode: Mode; token?: string; memberName?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const copy = COPY[mode];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("POST", "/api/wedding/auth", { action: mode, name, password, adminPassword, token });
      router.replace("/wedding/calendar");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "오류가 발생했어요.");
      setBusy(false);
    }
  }

  const disabled =
    busy ||
    (mode === "relogin" ? false : !name.trim()) ||
    (mode === "login" && !password) ||
    (mode === "setup" && !adminPassword);

  return (
    <form onSubmit={submit} className="flex flex-1 flex-col px-6 pb-10 pt-16">
      <div className="mb-2 text-5xl">💍</div>
      <h1 className="text-[26px] font-bold tracking-tight">
        {mode === "relogin" && memberName ? `${memberName}님, 어서 와요 🔑` : copy.title}
      </h1>
      <p className="mt-2 text-[15px] leading-relaxed text-[#777]">{copy.desc}</p>
      {mode !== "relogin" && (
        <div className="mt-8 space-y-3">
          <input
            className={inputCls}
            placeholder="이름 (예: 종수)"
            autoComplete="username"
            value={name}
            maxLength={20}
            onChange={(e) => setName(e.target.value)}
          />
          {mode === "login" && (
            <input
              className={inputCls}
              type="password"
              placeholder="비밀번호"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
          {mode === "setup" && (
            <input
              className={inputCls}
              type="password"
              placeholder="개설 비밀번호 (사이트 관리자 비밀번호)"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
            />
          )}
          {(mode === "setup" || mode === "join") &&
            (showPassword ? (
              <input
                className={inputCls}
                type="password"
                placeholder="내 비밀번호 (선택, 4자 이상)"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            ) : (
              <button type="button" onClick={() => setShowPassword(true)} className="px-1 text-[14px] text-[#999] underline">
                다른 기기용 비밀번호도 정해둘래요 (선택)
              </button>
            ))}
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="mt-auto pt-10">
        <PrimaryButton type="submit" disabled={disabled}>
          {busy ? "잠시만요…" : copy.button}
        </PrimaryButton>
      </div>
    </form>
  );
}
