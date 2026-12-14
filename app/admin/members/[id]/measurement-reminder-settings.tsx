"use client";

import { useState } from "react";

type CadenceType = "session" | "week" | "month";

const CADENCE_LABELS: Record<CadenceType, string> = {
  session: "회차",
  week: "주",
  month: "달",
};

export interface MeasurementReminderItem {
  id: number;
  cadenceType: CadenceType;
  intervalCount: number;
  message: string;
  lastMeasuredAt: string | null;
}

/** 측정 알림 하나(기존 항목 또는 "+ 알림 추가"로 만든 새 항목)의 주기·문구
    입력칸과 저장/삭제 버튼. */
function ReminderFields({
  intervalCount,
  setIntervalCount,
  cadenceType,
  setCadenceType,
  message,
  setMessage,
}: {
  intervalCount: string;
  setIntervalCount: (v: string) => void;
  cadenceType: CadenceType;
  setCadenceType: (v: CadenceType) => void;
  message: string;
  setMessage: (v: string) => void;
}) {
  return (
    <>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={1}
          value={intervalCount}
          onChange={(e) => setIntervalCount(e.target.value)}
          className="w-16 rounded-lg border border-line px-2 py-1.5 text-sm outline-none focus:border-coral"
        />
        <select
          value={cadenceType}
          onChange={(e) => setCadenceType(e.target.value as CadenceType)}
          className="rounded-lg border border-line bg-white px-2 py-1.5 text-sm outline-none focus:border-coral"
        >
          {(Object.keys(CADENCE_LABELS) as CadenceType[]).map((key) => (
            <option key={key} value={key}>
              {CADENCE_LABELS[key]}마다
            </option>
          ))}
        </select>
      </div>
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={2}
        placeholder="예: 인바디 측정하고 사진 찍어주세요!"
        className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral resize-y"
      />
    </>
  );
}

function validate(intervalCount: string, message: string): string | null {
  const interval = Number(intervalCount);
  if (!Number.isInteger(interval) || interval <= 0) return "주기는 1 이상의 숫자로 입력해주세요.";
  if (!message.trim()) return "알림 문구를 입력해주세요.";
  return null;
}

function ExistingReminderCard({
  item,
  onSaved,
  onDeleted,
}: {
  item: MeasurementReminderItem;
  onSaved: (updated: MeasurementReminderItem) => void;
  onDeleted: (id: number) => void;
}) {
  const [cadenceType, setCadenceType] = useState(item.cadenceType);
  const [intervalCount, setIntervalCount] = useState(String(item.intervalCount));
  const [message, setMessage] = useState(item.message);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const dirty =
    cadenceType !== item.cadenceType || intervalCount !== String(item.intervalCount) || message !== item.message;

  async function handleSave() {
    const err = validate(intervalCount, message);
    if (err) {
      setError(err);
      return;
    }
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/admin/measurement-reminders/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cadenceType, intervalCount: Number(intervalCount), message: message.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "저장에 실패했어요.");
        return;
      }
      onSaved({ ...item, cadenceType, intervalCount: Number(intervalCount), message: message.trim() });
      setSavedMsg("저장했어요.");
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirm("이 측정 알림을 삭제할까요?")) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/measurement-reminders/${item.id}`, { method: "DELETE" });
      if (!res.ok) {
        setError("삭제하지 못했어요.");
        return;
      }
      onDeleted(item.id);
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-line px-4 py-3 space-y-2.5">
      <ReminderFields
        intervalCount={intervalCount}
        setIntervalCount={setIntervalCount}
        cadenceType={cadenceType}
        setCadenceType={setCadenceType}
        message={message}
        setMessage={setMessage}
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-ink/40">
          {item.lastMeasuredAt ? `마지막 측정일 ${item.lastMeasuredAt}` : "아직 측정 기록이 없어요."}
        </p>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDelete}
            disabled={saving}
            className="text-xs text-red-400 hover:underline disabled:opacity-40"
          >
            삭제
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !dirty}
            className="rounded-full bg-ink text-white px-3.5 py-1.5 text-xs hover:bg-coral transition disabled:opacity-40"
          >
            {saving ? "저장 중..." : "저장"}
          </button>
        </div>
      </div>
      {error && <p className="text-xs text-coral">{error}</p>}
      {savedMsg && !error && <p className="text-xs text-sage">{savedMsg}</p>}
    </div>
  );
}

/** 인바디·운동 기록을 주기적으로(PT 회차/주/달 기준) 재도록 코치에게 알리는
    설정 — 회원 하나당 여러 개(예: 매주 운동기록 + 매달 인바디) 둘 수 있다.
    여기서 설정해두면, 다음 PT 일지 작성 화면에 때가 됐을 때 큰 배너로 뜬다
    (app/admin/members/[id]/pt-log/pt-log-form.tsx). */
export function MeasurementReminderSettings({
  memberId,
  initial,
}: {
  memberId: number;
  initial: MeasurementReminderItem[];
}) {
  const [items, setItems] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [newCadenceType, setNewCadenceType] = useState<CadenceType>("month");
  const [newIntervalCount, setNewIntervalCount] = useState("1");
  const [newMessage, setNewMessage] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [addSubmitting, setAddSubmitting] = useState(false);

  function startAdding() {
    setAdding(true);
    setNewCadenceType("month");
    setNewIntervalCount("1");
    setNewMessage("");
    setAddError(null);
  }

  async function handleAdd() {
    const err = validate(newIntervalCount, newMessage);
    if (err) {
      setAddError(err);
      return;
    }
    setAddSubmitting(true);
    setAddError(null);
    try {
      const res = await fetch(`/api/admin/members/${memberId}/measurement-reminders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cadenceType: newCadenceType,
          intervalCount: Number(newIntervalCount),
          message: newMessage.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAddError(data?.error ?? "추가에 실패했어요.");
        return;
      }
      const r = data.reminder;
      setItems((prev) => [
        ...prev,
        {
          id: r.id,
          cadenceType: r.cadence_type,
          intervalCount: r.interval_count,
          message: r.message,
          lastMeasuredAt: r.last_measured_at,
        },
      ]);
      setAdding(false);
    } catch {
      setAddError("네트워크 오류가 발생했어요.");
    } finally {
      setAddSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line/60 bg-white shadow-sm px-5 py-4 mb-6">
      <div className="flex items-center justify-between mb-3 gap-2">
        <p className="font-display text-base">📏 측정 알림</p>
        {!adding && (
          <button
            type="button"
            onClick={startAdding}
            className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs text-ink/60 hover:border-coral hover:text-coral transition"
          >
            + 알림 추가
          </button>
        )}
      </div>
      <p className="text-xs text-ink/50 mb-3">
        아래 주기가 되면 다음 PT 일지 작성 화면에 알림 문구가 크게 떠요. PT 일지에서 &quot;오늘
        측정함&quot;을 체크하면 그 알림만 거기서부터 다시 주기를 세요. 여러 개 설정해두면
        각각 따로 알려줘요.
      </p>

      <div className="space-y-3">
        {items.map((item) => (
          <ExistingReminderCard
            key={item.id}
            item={item}
            onSaved={(updated) => setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)))}
            onDeleted={(id) => setItems((prev) => prev.filter((i) => i.id !== id))}
          />
        ))}

        {adding && (
          <div className="rounded-xl border border-coral/40 bg-coral/5 px-4 py-3 space-y-2.5">
            <ReminderFields
              intervalCount={newIntervalCount}
              setIntervalCount={setNewIntervalCount}
              cadenceType={newCadenceType}
              setCadenceType={setNewCadenceType}
              message={newMessage}
              setMessage={setNewMessage}
            />
            {addError && <p className="text-xs text-coral">{addError}</p>}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleAdd}
                disabled={addSubmitting}
                className="rounded-full bg-ink text-white px-3.5 py-1.5 text-xs hover:bg-coral transition disabled:opacity-40"
              >
                {addSubmitting ? "추가 중..." : "추가"}
              </button>
              <button type="button" onClick={() => setAdding(false)} className="text-xs text-ink/40 hover:underline">
                취소
              </button>
            </div>
          </div>
        )}

        {items.length === 0 && !adding && <p className="text-sm text-ink/40">아직 설정된 측정 알림이 없어요.</p>}
      </div>
    </div>
  );
}
