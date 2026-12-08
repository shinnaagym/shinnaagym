"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { US_COLOR, type WeddingMember } from "@/lib/wedding/types";

export const ORANGE = "#ff9f1c";
export const inputCls =
  "w-full rounded-2xl bg-[#f3f4f6] px-4 py-3.5 text-[16px] outline-none placeholder:text-[#b5b8be] focus:ring-2 focus:ring-[#ffc466]";

/** API 호출 헬퍼 — 실패하면 서버 메시지로 Error를 던진다. */
export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "요청을 처리하지 못했어요.");
  return data as T;
}

/** 저장/삭제 뒤 화면 데이터를 다시 불러오는 공용 훅 */
export function useMutate() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      await fn();
      router.refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

const TABS = [
  { href: "/wedding/calendar", label: "캘린더", icon: "📅" },
  { href: "/wedding/money", label: "가계부", icon: "💰" },
  { href: "/wedding/trips", label: "여행", icon: "✈️" },
  { href: "/wedding/budget", label: "결혼예산", icon: "💍" },
  { href: "/wedding/us", label: "우리", icon: "💑" },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="sticky bottom-0 z-30 mt-auto border-t border-[#eee] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="grid grid-cols-5">
        {TABS.map((t) => {
          const active = path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[12px] ${
                  active ? "font-semibold text-[#ff9f1c]" : "text-[#9a9ea6]"
                }`}
              >
                <span className={`text-[22px] leading-none ${active ? "" : "opacity-50 grayscale"}`}>{t.icon}</span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function PageHeader({ title, right, sub }: { title: ReactNode; right?: ReactNode; sub?: ReactNode }) {
  return (
    <header className="px-5 pb-2 pt-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-bold tracking-tight">{title}</h1>
        {right}
      </div>
      {sub && <div className="mt-1 text-[14px] text-[#777]">{sub}</div>}
    </header>
  );
}

export function Fab({ onClick, label = "추가" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="fixed bottom-24 z-30 grid h-16 w-16 place-items-center rounded-full bg-[#ffb547] text-4xl font-light text-white shadow-lg shadow-orange-200 transition active:scale-95"
      style={{ right: "max(1.25rem, calc(50vw - 14rem + 1.25rem))" }}
    >
      +
    </button>
  );
}

/** 아래에서 올라오는 전체 화면 시트(일정 생성 화면 스타일) */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black/30" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 grid grid-cols-[3rem_1fr_3rem] items-center bg-white px-3 py-4">
          <span />
          <h2 className="text-center text-[19px] font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="text-3xl leading-none text-[#222]">
            ×
          </button>
        </div>
        <div className="flex flex-1 flex-col px-5 pb-8">{children}</div>
      </div>
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-2 mt-5 text-[15px] font-semibold text-[#ff9f1c]">{children}</div>;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-8 w-[3.4rem] shrink-0 rounded-full transition ${checked ? "bg-[#4cd070]" : "bg-[#e4e5e8]"}`}
    >
      <span
        className={`absolute top-0.5 h-7 w-7 rounded-full bg-white shadow transition-all ${checked ? "left-[1.55rem]" : "left-0.5"}`}
      />
    </button>
  );
}

export function Row({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[3.75rem] items-center justify-between gap-3 py-2">
      <div className="flex items-center gap-3 text-[17px]">
        <span className="w-6 text-center text-[20px] opacity-70">{icon}</span>
        {label}
      </div>
      {children}
    </div>
  );
}

export function PrimaryButton({ children, disabled, onClick, type = "button" }: {
  children: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className="w-full rounded-2xl bg-[#ffb547] py-4 text-[17px] font-semibold text-white transition active:scale-[0.99] disabled:bg-[#fdd9a0]"
    >
      {children}
    </button>
  );
}

export function ownerLabel(ownerId: number | null, members: WeddingMember[], meId: number): string {
  if (ownerId === null) return "우리";
  if (ownerId === meId) return "나";
  return members.find((m) => m.id === ownerId)?.name ?? "알 수 없음";
}

export function ownerColor(ownerId: number | null, members: WeddingMember[]): string {
  if (ownerId === null) return US_COLOR;
  return members.find((m) => m.id === ownerId)?.color ?? "#a0a8b5";
}

/** 나 / 상대(이름) / 우리 선택 칩 */
export function OwnerChips({
  value,
  onChange,
  members,
  meId,
  allowUs = true,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  members: WeddingMember[];
  meId: number;
  allowUs?: boolean;
}) {
  const ordered = [...members].sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : a.id - b.id));
  const options: Array<{ id: number | null; label: string; color: string }> = ordered.map((m) => ({
    id: m.id,
    label: m.id === meId ? "나" : m.name,
    color: m.color,
  }));
  if (allowUs) options.push({ id: null, label: "우리", color: US_COLOR });
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={String(o.id)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.id)}
            className="min-w-[5.5rem] rounded-full px-5 py-3 text-[16px] font-medium text-white transition"
            style={{ background: active ? o.color : "#e3e4e7" }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="mt-3 text-center text-[14px] text-[#e2553f]">{children}</p>;
}

/** 금액 입력: 숫자만 받아 콤마를 붙여 보여준다. */
export function MoneyInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const shown = value ? Number(value).toLocaleString("ko-KR") : "";
  return (
    <div className="relative">
      <input
        inputMode="numeric"
        className={`${inputCls} pr-10 text-right`}
        placeholder={placeholder ?? "0"}
        value={shown}
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 13))}
      />
      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[#888]">원</span>
    </div>
  );
}

export function SelectChips({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={`rounded-full px-3.5 py-2 text-[14px] transition ${
            value === o ? "bg-[#ffb547] font-semibold text-white" : "bg-[#f1f2f4] text-[#555]"
          }`}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

export function DeleteButton({ onClick, busy }: { onClick: () => void; busy?: boolean }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        if (confirm("삭제할까요?")) onClick();
      }}
      className="mt-3 w-full rounded-2xl py-3 text-[15px] text-[#e2553f]"
    >
      삭제하기
    </button>
  );
}

const URL_RE = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;

/** 메모 속 주소(https://…, www.…)를 눌러서 바로 열리는 링크로 바꿔 보여준다. */
export function Linkify({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part;
        // 문장 끝 마침표·괄호 등은 주소에서 뺀다.
        const url = part.replace(/[.,!?;:)\]}'"]+$/, "");
        const rest = part.slice(url.length);
        const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
        return (
          <span key={i}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="break-all font-medium text-[#3a8ee6] underline underline-offset-2"
            >
              {url}
            </a>
            {rest}
          </span>
        );
      })}
    </>
  );
}

/** 안에 링크를 넣을 수 있는 눌리는 카드(<button> 안에는 <a>를 넣을 수 없어서 div로). */
export function CardButton({ onClick, className, children }: { onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      className={`cursor-pointer ${className ?? ""}`}
    >
      {children}
    </div>
  );
}
