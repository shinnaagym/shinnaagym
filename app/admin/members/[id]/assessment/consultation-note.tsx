"use client";

import { useState } from "react";
import { DisclosureToggle } from "@/app/components/DisclosureToggle";

/** 이 회원의 상담 내용을 자유롭게 적어두는 메모장 — 회원마다 하나씩, 최신 내용만
    저장된다. collapsible을 주면(새 PT 일지 작성 화면처럼 이미 화면이 긴 곳)
    기본은 접힌 채로 두고 펼쳐야 보이게 한다 — 회원 상세 화면(기존 쓰임)은
    collapsible을 안 주면 그대로 항상 펼쳐진 채 보인다. */
export function ConsultationNote({
  memberId,
  initialValue,
  collapsible = false,
}: {
  memberId: number;
  initialValue: string;
  collapsible?: boolean;
}) {
  const [value, setValue] = useState(initialValue);
  const [savedValue, setSavedValue] = useState(initialValue);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(!collapsible);

  const dirty = value !== savedValue;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consultationNote: value }),
      });
      if (!res.ok) {
        setError("저장에 실패했어요.");
        return;
      }
      setSavedValue(value);
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line/60 bg-white shadow-sm px-5 py-4 mb-6">
      <div className="flex items-center justify-between mb-2 gap-2">
        <p className="font-display text-base">상담 내용</p>
        <div className="flex items-center gap-3 shrink-0">
          {(!collapsible || expanded) && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !dirty}
              className="rounded-full bg-ink text-white px-4 py-1.5 text-sm hover:bg-coral transition disabled:opacity-40"
            >
              {saving ? "저장 중..." : "저장"}
            </button>
          )}
          {collapsible && (
            <DisclosureToggle
              expanded={expanded}
              onToggle={() => setExpanded((v) => !v)}
              label={expanded ? "상담 내용 접기" : "상담 내용 펼치기"}
            />
          )}
        </div>
      </div>
      {expanded && (
        <>
          <textarea
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="이 회원과 나눈 상담 내용을 메모해두세요."
            rows={4}
            className="w-full rounded-xl border border-line px-3.5 py-2.5 text-sm outline-none focus:border-coral resize-y"
          />
          {error && <p className="text-sm text-coral mt-1.5">{error}</p>}
        </>
      )}
    </div>
  );
}
