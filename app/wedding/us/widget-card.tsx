"use client";

import { useState } from "react";
import { WIDGET_SCRIPT_VERSION, widgetScript } from "@/lib/wedding/widget-script";
import { api } from "../ui";

export function WidgetCard({ origin }: { origin: string }) {
  const [token, setToken] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(renew = false) {
    setBusy(true);
    setMsg("");
    try {
      const r = await api<{ token: string }>(renew ? "POST" : "GET", "/api/wedding/widget-token");
      setToken(r.token);
      if (renew) setMsg("새 주소를 만들었어요. 스크립트를 다시 복사해 붙여넣어주세요.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "불러오지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(widgetScript(origin, token));
      setMsg("복사했어요! Scriptable에 붙여넣으세요.");
    } catch {
      setMsg("복사하지 못했어요. 아래 글상자를 길게 눌러 전체 선택 후 복사해주세요.");
    }
  }

  return (
    <section className="rounded-3xl bg-[#f6f7f9] p-5">
      <h2 className="mb-1 text-[16px] font-bold">📱 잠금화면 위젯</h2>
      <p className="text-[13px] leading-relaxed text-[#888]">아이폰 잠금화면·홈 화면에 오늘 할일·습관을 띄워요.</p>

      {/* 잠금화면에 보이는 모습 미리보기 */}
      <div className="mt-3 rounded-2xl bg-gradient-to-br from-[#3a3d42] to-[#1d1f22] px-5 py-4 text-white">
        <div className="text-center text-[13px] opacity-80">12월 9일 (수)</div>
        <div className="mb-2 text-center text-[44px] font-semibold leading-none tracking-tight opacity-90">1:10</div>
        <ul className="space-y-0.5 text-[13px]">
          {["지피티 식단 사진", "수지니 필라이즈", "가다실"].map((t) => (
            <li key={t} className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] border-[1.5px] border-white" />
              {t}
            </li>
          ))}
        </ul>
      </div>

      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            if (!token) load();
          }}
          className="mt-3 w-full rounded-xl bg-[#ffb547] py-3 text-[15px] font-semibold text-white"
        >
          위젯 설정하기
        </button>
      ) : (
        <div className="mt-4 text-[14px] leading-relaxed">
          <ol className="list-decimal space-y-2 pl-5 text-[#444]">
            <li>
              App Store에서 <b>Scriptable</b>(무료)을 설치해요.
            </li>
            <li>
              아래 <b>스크립트 복사</b>를 누르고, Scriptable을 열어 오른쪽 위 <b>＋</b> → 붙여넣기 → 제목을 <b>할일 위젯</b>으로
              바꿔 저장해요. 아래 ▶를 눌러 오늘 할일이 보이면 성공이에요(이건 미리보기예요).
            </li>
            <li>
              잠금화면을 길게 눌러 <b>사용자화 → 잠금 화면 → 위젯 추가</b> → <b>Scriptable</b>의 넓은(직사각형) 위젯을 골라요.
            </li>
            <li>
              편집 화면에서 추가한 위젯을 한 번 눌러 <b>Script</b>를 <b>할일 위젯</b>으로 골라요. <b>Parameter</b>에{" "}
              <code>habit</code>을 넣으면 습관, <code>all</code>이면 둘 다 보여요.
            </li>
            <li>
              잠금화면에서 위젯을 누르면 <b>체크 목록</b>이 열려요. 항목을 누르면 바로 체크돼요.
            </li>
          </ol>
          <p className="mt-2 text-[12px] text-[#999]">
            홈 화면에 할일 위젯을 두려면 Parameter에 <code>todo</code>를 적어요(비워두면 달력이 나와요). 체크한 결과가 위젯에 보이기까지는 아이폰이 정한 새로고침
            주기(보통 몇 분~십여 분)만큼 걸릴 수 있어요.
          </p>
          <div className="mt-4 rounded-2xl bg-white p-4">
            <h3 className="mb-1.5 text-[14px] font-bold">📅 홈 화면 달력 위젯</h3>
            <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-[#444]">
              <li>
                홈 화면 빈 곳을 길게 눌러 <b>편집 → 위젯 추가 → Scriptable</b>에서 크기를 골라요.
                <br />
                <b>큰 위젯 = 한 달</b>, <b>중간 위젯 = 이번 주</b>, 작은 위젯 = 작은 달력이에요.
              </li>
              <li>
                추가한 위젯을 길게 눌러 <b>위젯 편집</b> → Script만 <b>할일 위젯</b>으로 고르면 돼요. Parameter는 비워둬요.
              </li>
              <li>
                <b>지난달·다음달</b>도 보려면 큰 위젯을 2개 더 추가해 Parameter에 <code>지난달</code>, <code>다음달</code>을 적고, 위젯을
                끌어서 이번 달 위젯 위에 겹쳐요. 하나로 합쳐진 위젯(스마트 스택)을 <b>위아래로 쓸어 넘기면</b> 지난달 · 이번 달 · 다음달을 볼 수
                있어요.
              </li>
            </ol>
            <p className="mt-1.5 text-[12px] text-[#999]">
              앱 캘린더(전체 보기)처럼 일정·기념일·여행이 보이고, 누르면 앱 캘린더가 열려요. 같은 스크립트를 쓰니 따로 복사할
              필요 없어요.
            </p>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={!token || busy}
              onClick={copy}
              className="flex-1 rounded-xl bg-[#ffb547] py-3 text-[15px] font-semibold text-white disabled:opacity-50"
            >
              스크립트 복사 ({WIDGET_SCRIPT_VERSION})
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm("새 주소를 만들면 지금 쓰던 위젯은 더 이상 열리지 않아요. 만들까요?")) load(true);
              }}
              className="rounded-xl bg-white px-3 py-3 text-[13px] text-[#888]"
            >
              주소 새로 만들기
            </button>
          </div>
          {token && (
            <textarea
              readOnly
              aria-label="위젯 스크립트"
              className="mt-3 h-24 w-full resize-none rounded-xl bg-white p-3 font-mono text-[11px] text-[#666]"
              value={widgetScript(origin, token)}
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
          <p className="mt-2 text-[12px] text-[#999]">
            이 스크립트에는 내 할일만 읽을 수 있는 비밀 주소가 들어 있어요. 다른 사람에게 보내지 마세요.
          </p>
        </div>
      )}
      {msg && <p className="mt-2 text-center text-[13px] text-[#ff9f1c]">{msg}</p>}
    </section>
  );
}
