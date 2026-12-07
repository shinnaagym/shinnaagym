"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorText, PrimaryButton, api, inputCls } from "../ui";

type Mode = "login" | "setup" | "join";

const COPY: Record<Mode, { title: string; desc: string; button: string }> = {
  login: { title: "다시 만나서 반가워요", desc: "초대받을 때 정한 이름과 비밀번호로 들어와요.", button: "들어가기" },
  setup: {
    title: "우리만의 공간 만들기",
    desc: "처음 한 번만 개설해요. 개설한 뒤 상대방에게 초대 링크를 보내면 둘만 볼 수 있어요.",
    button: "공간 만들기",
  },
  join: { title: "초대장이 도착했어요 💌", desc: "앞으로 로그인할 이름과 비밀번호를 정해주세요.", button: "함께하기" },
};

export function AuthForm({ mode, token }: { mode: Mode; token?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const copy = COPY[mode];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("POST", "/api/wedding/auth", { action: mode, name, password, adminPassword, token });
      router.replace("/wedding");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "오류가 발생했어요.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-1 flex-col px-6 pb-10 pt-16">
      <div className="mb-2 text-5xl">💍</div>
      <h1 className="text-[26px] font-bold tracking-tight">{copy.title}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-[#777]">{copy.desc}</p>
      <div className="mt-8 space-y-3">
        <input
          className={inputCls}
          placeholder="이름 (예: 종수)"
          autoComplete="username"
          value={name}
          maxLength={20}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          className={inputCls}
          type="password"
          placeholder={mode === "login" ? "비밀번호" : "비밀번호 (4자 이상)"}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {mode === "setup" && (
          <input
            className={inputCls}
            type="password"
            placeholder="개설 비밀번호 (사이트 관리자 비밀번호)"
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
          />
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="mt-auto pt-10">
        <PrimaryButton type="submit" disabled={busy || !name.trim() || !password}>
          {busy ? "잠시만요…" : copy.button}
        </PrimaryButton>
      </div>
    </form>
  );
}
