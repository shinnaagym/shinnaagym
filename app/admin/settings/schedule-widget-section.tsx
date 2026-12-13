"use client";

import { useState } from "react";
import { scheduleWidgetScript } from "@/lib/schedule-widget-script";
import type { CoachRow } from "@/lib/db";

/** 코치 한 명의 주간 스케줄을 아이폰 홈 화면 위젯(Scriptable)으로 띄우는
    설정 섹션. 종수진♥️ 가계부의 잠금화면 위젯(app/wedding/us/widget-card.tsx)과
    같은 패턴 — 위젯은 보기 전용이고, 탭하면 그 코치로 필터링된 스케줄표가
    앱에서 열려 거기서 수정한다. */
export function ScheduleWidgetSection({ origin, coaches }: { origin: string; coaches: CoachRow[] }) {
  const [token, setToken] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(renew = false) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/admin/schedule-widget-token", { method: renew ? "POST" : "GET" });
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) {
        // 서버가 JSON이 아닌 응답을 보낸 경우 — 원인을 좁히기 위해 상태 코드와
        // 응답 앞부분을 그대로 보여준다(다음에 같은 문제가 또 생기면 이 문구를
        // 보고 바로 원인을 알 수 있도록).
        const bodyText = await res.text().catch(() => "");
        throw new Error(
          `서버 응답이 이상해요 (status ${res.status}, content-type "${contentType || "없음"}"): ${bodyText.slice(0, 120)}`,
        );
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "불러오지 못했어요.");
      setToken(data.token);
      if (renew) setMsg("새 주소를 만들었어요. 스크립트를 다시 복사해 붙여넣어주세요.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "불러오지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(scheduleWidgetScript(origin, token));
      setMsg("복사했어요! Scriptable에 붙여넣으세요.");
    } catch {
      setMsg("복사하지 못했어요. 아래 글상자를 길게 눌러 전체 선택 후 복사해주세요.");
    }
  }

  return (
    <section id="schedule-widget" className="rounded-2xl bg-white border border-line/60 shadow-sm p-6">
      <h2 className="font-display text-lg mb-1">📱 스케줄표 홈 화면 위젯</h2>
      <p className="text-xs text-ink/50 mb-4">
        아이폰 홈 화면에 코치 한 명의 이번 주(월~토) 스케줄을 띄워요. 위젯 자체에서는
        수정할 수 없고, 탭하면 그 코치로 필터링된 스케줄표가 앱에서 열려 바로 수정할 수
        있어요.
      </p>

      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            if (!token) load();
          }}
          className="rounded-full bg-ink text-white px-4 py-2 text-sm font-medium hover:bg-coral transition"
        >
          위젯 설정하기
        </button>
      ) : (
        <div className="text-sm leading-relaxed">
          <ol className="list-decimal space-y-2 pl-5 text-ink/70">
            <li>
              App Store에서 <b>Scriptable</b>(무료)을 설치해요.
            </li>
            <li>
              아래 <b>스크립트 복사</b>를 누르고, Scriptable을 열어 오른쪽 위 <b>＋</b> → 붙여넣기 → 제목을{" "}
              <b>스케줄 위젯</b>으로 바꿔 저장해요.
            </li>
            <li>
              홈 화면을 길게 눌러 <b>위젯 추가</b> → <b>Scriptable</b>의 <b>큰(4×4)</b> 위젯을 골라야 월~토 전체가
              보여요(작은·중간 크기는 공간이 부족해 오늘 치만 보여요).
            </li>
            <li>
              추가한 위젯을 길게 눌러 <b>위젯 편집</b> → <b>Script</b>를 <b>스케줄 위젯</b>으로 고르고, <b>Parameter</b>
              에 코치 이름을 입력해요. 지금 등록된 코치:{" "}
              {coaches.length > 0 ? coaches.map((c) => c.name).join(", ") : "없음"}
            </li>
          </ol>
          <p className="mt-2 text-xs text-ink/40">
            위젯은 아이폰이 정한 주기(보통 15분~1시간)로 새로고침돼요. 코치별로 위젯을 여러 개 추가해 각자 Parameter만
            다르게 넣으면 돼요.
          </p>
          <p className="mt-2 text-xs text-ink/40">
            위젯 자체는 스와이프를 감지하지 못해서, 좌우로 넘겨 다른 주를 보려면 위젯을{" "}
            <b>여러 개 겹쳐 쌓아</b>(위젯 스택) 아이폰 자체 기능으로 넘겨야 해요. Parameter 끝에 띄어쓰고{" "}
            <b>+1</b>(다음 주) 또는 <b>-1</b>(지난 주)을 붙인 위젯을 하나씩 더 추가한 다음, 홈 화면에서 두 위젯을
            서로 겹치도록 끌어다 놓으면 하나로 합쳐져요(이후 그 위에서 <b>좌우로 스와이프</b>하면 주가 넘어가요).
            예: <b>신종수</b>, <b>신종수 +1</b>, <b>신종수 -1</b> 이렇게 세 개를 만들어 쌓아두세요.
          </p>
          <p className="mt-2 text-xs text-ink/40">
            애플이 정한 홈 화면 위젯의 최대 크기가 <b>큰(4×4)</b>이라 그보다 더 키울 수는 없어요. 화면 전체를 꽉 채워
            보고 싶으면, Scriptable 앱에서 <b>스케줄 위젯</b> 스크립트를 직접 열어 실행하거나, 공유 버튼으로{" "}
            <b>홈 화면에 추가</b>해 아이콘으로 만들어두고 탭하면 돼요 — 위젯이 아니라 화면 전체 목록으로 열려요(자동
            새로고침은 안 되고, 열 때마다 최신 내용을 다시 불러와요).
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={!token || busy}
              onClick={copy}
              className="flex-1 rounded-full bg-ink text-white py-2.5 text-sm font-medium hover:bg-coral transition disabled:opacity-50"
            >
              스크립트 복사
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm("새 주소를 만들면 지금 쓰던 위젯은 더 이상 열리지 않아요. 만들까요?")) load(true);
              }}
              className="rounded-full border border-line px-3 py-2.5 text-xs text-ink/60 hover:bg-bone transition"
            >
              주소 새로 만들기
            </button>
          </div>
          {token && (
            <textarea
              readOnly
              aria-label="위젯 스크립트"
              className="mt-3 h-24 w-full resize-none rounded-xl border border-line bg-bone/40 p-3 font-mono text-[11px] text-ink/60"
              value={scheduleWidgetScript(origin, token)}
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
          <p className="mt-2 text-xs text-ink/40">
            이 스크립트에는 수업 일정을 읽을 수 있는 비밀 주소가 들어 있어요. 다른 사람에게 보내지 마세요.
          </p>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-coral">{msg}</p>}
    </section>
  );
}
