// 아이폰 홈 화면 위젯(Scriptable) 스크립트 생성 — 순수 함수(테스트 가능).

/**
 * 코치별 주간(월~토) PT 스케줄을 보여주는 홈 화면 위젯용 Scriptable 스크립트.
 * 위젯 편집 화면의 Parameter에 코치 이름을 넣으면 그 코치 것만 보인다.
 * 위젯을 누르면 그 코치로 필터링된 앱의 스케줄표가 열린다(위젯 자체에서는
 * 수정할 수 없고, 탭해서 앱으로 들어가 수정한다).
 */
export function scheduleWidgetScript(origin: string, token: string): string {
  const apiBase = JSON.stringify(`${origin}/api/admin/schedule-widget?t=${token}`);
  const appBase = JSON.stringify(`${origin}/admin/schedule`);
  return `// 신나아짐 코치별 주간 스케줄 위젯 (Scriptable)
// 위젯 편집 > Parameter에 코치 이름(예: 신종수)을 입력하세요.
const API_BASE = ${apiBase};
const APP_BASE = ${appBase};
const coachName = String(args.widgetParameter || "").trim();

let data = null;
let errorMsg = "";
if (!coachName) {
  errorMsg = "위젯 Parameter에 코치 이름을 입력해주세요";
} else {
  try {
    const req = new Request(\`\${API_BASE}&coach=\${encodeURIComponent(coachName)}\`);
    req.timeoutInterval = 10;
    data = await req.loadJSON();
    if (data && data.error) errorMsg = data.error;
  } catch (e) {
    errorMsg = "불러오지 못했어요";
  }
}

const family = config.runsInWidget ? config.widgetFamily || "systemLarge" : "systemLarge";
const w = new ListWidget();
w.url = coachName ? \`\${APP_BASE}?coach=\${encodeURIComponent(coachName)}\` : APP_BASE;
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
w.backgroundColor = Color.white();
w.setPadding(12, 12, 10, 12);

const ink = new Color("#222222");
const dim = new Color("#9a9ea6");

const head = w.addStack();
head.centerAlignContent();
const title = head.addText(data ? \`\${data.coachName} · \${data.weekLabel}\` : coachName || "코치 스케줄");
title.font = Font.boldSystemFont(family === "systemSmall" ? 11 : 13);
title.textColor = new Color("#ff6b57");
title.lineLimit = 1;
w.addSpacer(6);

if (errorMsg || !data) {
  const t = w.addText(errorMsg || "불러오지 못했어요");
  t.font = Font.systemFont(12);
  t.textColor = dim;
  w.addSpacer();
} else if (family === "systemLarge" || family === "systemExtraLarge") {
  // 큰 위젯: 월~토 6일을 가로로 나란히.
  const row = w.addStack();
  row.spacing = 4;
  for (const day of data.days) {
    const col = row.addStack();
    col.layoutVertically();
    col.size = new Size(0, 0);
    const dayHead = col.addText(\`\${day.weekday} \${Number(day.date.slice(5, 7))}/\${Number(day.date.slice(8, 10))}\`);
    dayHead.font = Font.boldSystemFont(10);
    dayHead.textColor = ink;
    col.addSpacer(3);
    const shown = day.items.slice(0, 6);
    for (const it of shown) {
      const name = col.addText(it.name);
      name.font = Font.systemFont(9.5);
      name.textColor = ink;
      name.lineLimit = 1;
      if (it.total > 0) {
        const prog = col.addText(\`\${it.ordinal}/\${it.total}\`);
        prog.font = Font.systemFont(8.5);
        prog.textColor = dim;
      }
      col.addSpacer(3);
    }
    if (day.items.length === 0) {
      const none = col.addText("-");
      none.font = Font.systemFont(9.5);
      none.textColor = dim;
    } else if (day.items.length > shown.length) {
      const more = col.addText(\`+\${day.items.length - shown.length}\`);
      more.font = Font.systemFont(8.5);
      more.textColor = dim;
    }
    col.addSpacer();
  }
} else {
  // 작은/중간 위젯: 공간이 부족해 오늘 치만 세로 목록으로 보여준다.
  // toISOString()은 UTC 기준이라 자정 전후 7~9시간은 날짜가 하루 밀리므로,
  // 기기(한국) 로컬 날짜 구성요소로 직접 조합한다.
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const todayKey = \`\${now.getFullYear()}-\${pad(now.getMonth() + 1)}-\${pad(now.getDate())}\`;
  const today = data.days.find((d) => d.date === todayKey);
  const items = today ? today.items : [];
  const max = family === "systemSmall" ? 4 : 8;
  if (items.length === 0) {
    const t = w.addText("오늘 수업 없음");
    t.font = Font.systemFont(12);
    t.textColor = dim;
  } else {
    const shown = items.slice(0, max);
    for (const it of shown) {
      const line = w.addText(it.total > 0 ? \`\${it.name} \${it.ordinal}/\${it.total}\` : it.name);
      line.font = Font.systemFont(12);
      line.textColor = ink;
      line.lineLimit = 1;
      w.addSpacer(2);
    }
    if (items.length > shown.length) {
      const more = w.addText(\`+ \${items.length - shown.length}명 더\`);
      more.font = Font.systemFont(11);
      more.textColor = dim;
    }
  }
  w.addSpacer();
}

if (config.runsInWidget) {
  // 위젯으로 쓸 때: 애플이 정한 가장 큰 홈 화면 위젯 크기(큰·4×4)까지만 가능하다.
  Script.setWidget(w);
} else {
  // Scriptable 안에서 직접 실행했을 때(또는 공유 시트의 "홈 화면에 추가"로
  // 만든 아이콘을 탭했을 때): 위젯 크기 제한이 없는 화면 꽉 찬 목록으로 보여준다.
  const table = new UITable();
  table.showSeparators = true;
  if (errorMsg || !data) {
    const row = new UITableRow();
    row.addText(errorMsg || "불러오지 못했어요");
    table.addRow(row);
  } else {
    const headRow = new UITableRow();
    headRow.isHeader = true;
    const headCell = headRow.addText(\`\${data.coachName} · \${data.weekLabel}\`);
    headCell.titleColor = new Color("#ff6b57");
    table.addRow(headRow);
    for (const day of data.days) {
      const dayRow = new UITableRow();
      dayRow.isHeader = true;
      const dayLabel = \`\${day.weekday} \${Number(day.date.slice(5, 7))}/\${Number(day.date.slice(8, 10))}\`;
      dayRow.addText(day.items.length ? \`\${dayLabel} · \${day.items.length}명\` : dayLabel);
      table.addRow(dayRow);
      if (day.items.length === 0) {
        const row = new UITableRow();
        const cell = row.addText("-");
        cell.titleColor = dim;
        table.addRow(row);
      } else {
        for (const it of day.items) {
          const row = new UITableRow();
          row.addText(it.name, it.total > 0 ? \`\${it.ordinal}/\${it.total}\` : "");
          table.addRow(row);
        }
      }
    }
  }
  await table.present(true);
}
Script.complete();
`;
}
