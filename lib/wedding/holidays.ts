// 대한민국 공휴일(「관공서의 공휴일에 관한 규정」 기준) 계산 — 순수 함수.
import { addDays, lunarToSolar, weekday } from "./dates.ts";

type Rule = "none" | "weekend" | "sunday";
interface Base {
  dates: string[]; // 연휴는 여러 날
  name: string;
  /** 대체공휴일: weekend = 토·일·다른 공휴일과 겹칠 때, sunday = 일요일·다른 공휴일과 겹칠 때(설·추석) */
  sub: Rule;
}

/** 선거일·임시공휴일처럼 해마다 정해지는 날(확정된 것만). */
const EXTRA: Record<string, string> = {
  "2024-04-10": "국회의원선거",
  "2024-10-01": "임시공휴일",
  "2025-01-27": "임시공휴일",
  "2025-06-03": "대통령선거",
  "2026-06-03": "지방선거",
};

const cache = new Map<number, Map<string, string>>();

/** 그 해의 공휴일(날짜 → 이름). 대체공휴일 포함. 음력 계산이 안 되는 환경이면 설·추석·부처님오신날은 빠진다. */
export function holidaysOfYear(year: number): Map<string, string> {
  const hit = cache.get(year);
  if (hit) return hit;
  const fixed = (md: string) => `${year}-${md}`;
  const around = (k: string | null) => (k ? [addDays(k, -1), k, addDays(k, 1)] : []);
  const list: Base[] = ([
    { dates: [fixed("01-01")], name: "신정", sub: "none" },
    { dates: around(lunarToSolar(year, 1, 1)), name: "설날", sub: "sunday" },
    { dates: [fixed("03-01")], name: "삼일절", sub: "weekend" },
    // 노동절·제헌절은 2026년부터 공휴일
    ...(year >= 2026 ? [{ dates: [fixed("05-01")], name: "노동절", sub: "weekend" as const }] : []),
    { dates: [fixed("05-05")], name: "어린이날", sub: "weekend" },
    { dates: [lunarToSolar(year, 4, 8)].filter((k): k is string => !!k), name: "부처님오신날", sub: "weekend" },
    { dates: [fixed("06-06")], name: "현충일", sub: "none" },
    ...(year >= 2026 ? [{ dates: [fixed("07-17")], name: "제헌절", sub: "weekend" as const }] : []),
    { dates: [fixed("08-15")], name: "광복절", sub: "weekend" },
    { dates: around(lunarToSolar(year, 8, 15)), name: "추석", sub: "sunday" },
    { dates: [fixed("10-03")], name: "개천절", sub: "weekend" },
    { dates: [fixed("10-09")], name: "한글날", sub: "weekend" },
    { dates: [fixed("12-25")], name: "성탄절", sub: "weekend" },
  ] satisfies Base[]).filter((b) => b.dates.length);

  const out = new Map<string, string>();
  const count = new Map<string, number>();
  for (const b of list)
    for (const k of b.dates) {
      out.set(k, out.has(k) ? `${out.get(k)}·${b.name}` : b.name);
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  for (const [k, name] of Object.entries(EXTRA)) if (k.startsWith(`${year}-`)) out.set(k, out.get(k) ?? name);

  // 대체공휴일: 겹친 날 다음의 첫 번째 평일(공휴일·주말이 아닌 날).
  const sorted = [...list].sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
  for (const b of sorted) {
    if (b.sub === "none") continue;
    const overlaps = b.dates.filter((k) => {
      const d = weekday(k);
      return d === 0 || (b.sub === "weekend" && d === 6) || (count.get(k) ?? 0) > 1;
    }).length;
    for (let n = 0, k = b.dates.at(-1)!; n < overlaps; ) {
      k = addDays(k, 1);
      const d = weekday(k);
      if (d === 0 || d === 6 || out.has(k)) continue;
      out.set(k, "대체공휴일");
      n++;
    }
    // 같은 날 겹친 두 공휴일이 각각 대체일을 받지 않도록 한 번만 센다.
    for (const k of b.dates) if ((count.get(k) ?? 0) > 1) count.set(k, 1);
  }
  cache.set(year, out);
  return out;
}

/** [from, to] 사이 공휴일(날짜 → 이름). */
export function holidaysIn(from: string, to: string): Map<string, string> {
  const out = new Map<string, string>();
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++)
    for (const [k, v] of holidaysOfYear(y)) if (k >= from && k <= to) out.set(k, v);
  return out;
}

