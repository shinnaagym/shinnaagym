"use client";

import { useEffect, useState } from "react";
import { Toggle, api } from "../ui";

type Pref = "dday" | "event" | "activity";
type Prefs = Record<Pref, boolean>;
type Status = "loading" | "unsupported" | "ios-browser" | "denied" | "off" | "on";

const PREF_ROWS: { key: Pref; label: string; sub: string }[] = [
  { key: "dday", label: "💕 디데이", sub: "기념일·결혼식 7·3·1일 전과 당일 아침" },
  { key: "event", label: "📅 일정", sub: "오늘 일정, 결혼 준비 결제일 아침 8시쯤" },
  { key: "activity", label: "💸 상대방 기록", sub: "상대가 가계부·일정을 등록하면 바로" },
];

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration() {
  return navigator.serviceWorker.register("/wedding-sw.js", { scope: "/wedding" });
}

export function PushCard() {
  const [status, setStatus] = useState<Status>("loading");
  const [prefs, setPrefs] = useState<Prefs>({ dday: true, event: true, activity: true });
  const [publicKey, setPublicKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!supported) {
        setStatus(ios && !standalone ? "ios-browser" : "unsupported");
        return;
      }
      try {
        const data = await api<{ publicKey: string; prefs: Prefs }>("GET", "/api/wedding/push");
        setPublicKey(data.publicKey);
        setPrefs(data.prefs);
        const reg = await navigator.serviceWorker.getRegistration("/wedding");
        const sub = await reg?.pushManager.getSubscription();
        if (sub && Notification.permission === "granted") {
          // 서버 쪽 기록이 지워졌을 수도 있으니 다시 알려둔다.
          await api("POST", "/api/wedding/push", { subscription: sub.toJSON() });
          setStatus("on");
        } else {
          setStatus(Notification.permission === "denied" ? "denied" : "off");
        }
      } catch {
        setStatus("off");
      }
    })();
  }, []);

  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "알림 설정을 바꾸지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  const enable = () =>
    work(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      let sub: PushSubscription;
      try {
        sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      } catch {
        throw new Error("알림을 켜지 못했어요. 휴대폰 설정에서 이 앱의 알림이 허용돼 있는지 확인해주세요.");
      }
      await api("POST", "/api/wedding/push", { subscription: sub.toJSON() });
      setStatus("on");
      setMsg("이 기기에서 알림을 받아요 🔔");
    });

  const disable = () =>
    work(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/wedding");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await api("DELETE", "/api/wedding/push", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setStatus("off");
    });

  const test = () =>
    work(async () => {
      await api("POST", "/api/wedding/push", { action: "test" });
      setMsg("테스트 알림을 보냈어요. 곧 도착해요!");
    });

  const toggle = (key: Pref, on: boolean) =>
    work(async () => {
      setPrefs((p) => ({ ...p, [key]: on }));
      try {
        await api("PUT", "/api/wedding/push", { pref: key, on });
      } catch (e) {
        setPrefs((p) => ({ ...p, [key]: !on }));
        throw e;
      }
    });

  return (
    <section className="rounded-3xl bg-[#f6f7f9] p-5">
      <h2 className="mb-1 text-[16px] font-bold">🔔 휴대폰 알림</h2>
      <p className="mb-3 text-[13px] leading-relaxed text-[#888]">
        다가오는 디데이, 오늘 일정, 상대방의 가계부 기록을 휴대폰 상단 알림으로 받아요. 각자 자기 휴대폰에서 켜야 해요.
      </p>

      {status === "loading" && <p className="text-[14px] text-[#aaa]">확인하는 중…</p>}
      {status === "ios-browser" && (
        <p className="rounded-2xl bg-white p-4 text-[14px] leading-relaxed text-[#555]">
          아이폰은 <b>홈 화면에 추가한 앱</b>에서만 알림을 받을 수 있어요.
          <br />
          사파리 공유 버튼 → <b>홈 화면에 추가</b> → 홈 화면의 종수진♥️ 앱으로 들어와서 여기서 켜주세요. (iOS 16.4 이상)
        </p>
      )}
      {status === "unsupported" && (
        <p className="rounded-2xl bg-white p-4 text-[14px] text-[#555]">이 브라우저는 알림을 지원하지 않아요. 크롬이나 홈 화면 앱에서 열어주세요.</p>
      )}
      {status === "denied" && (
        <p className="rounded-2xl bg-white p-4 text-[14px] leading-relaxed text-[#555]">
          알림이 차단돼 있어요. 휴대폰 <b>설정 → 알림 → 종수진♥️</b>(안드로이드는 크롬 사이트 설정)에서 알림을 허용한 뒤 다시 열어주세요.
        </p>
      )}
      {status === "off" && (
        <button
          type="button"
          disabled={busy || !publicKey}
          onClick={enable}
          className="w-full rounded-2xl bg-[#ffb547] py-3.5 text-[16px] font-bold text-white disabled:opacity-50"
        >
          이 기기에서 알림 받기
        </button>
      )}
      {status === "on" && (
        <>
          <div className="divide-y divide-[#eceef1] rounded-2xl bg-white px-4">
            {PREF_ROWS.map((r) => (
              <div key={r.key} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-[15px] font-semibold">{r.label}</p>
                  <p className="text-[12px] text-[#999]">{r.sub}</p>
                </div>
                <Toggle checked={prefs[r.key]} label={r.label} onChange={(v) => toggle(r.key, v)} />
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={test}
              className="flex-1 rounded-xl bg-[#ffb547] py-2.5 text-[14px] font-semibold text-white disabled:opacity-50"
            >
              테스트 알림 보내기
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={disable}
              className="rounded-xl bg-white px-4 py-2.5 text-[14px] font-semibold text-[#888] disabled:opacity-50"
            >
              이 기기 끄기
            </button>
          </div>
        </>
      )}
      {msg && <p className="mt-3 text-center text-[13px] text-[#666]">{msg}</p>}
    </section>
  );
}
