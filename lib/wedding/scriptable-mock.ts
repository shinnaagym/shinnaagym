// 테스트 전용: Scriptable API를 흉내 내서 위젯 스크립트를 실제로 돌리고, 그려진 위젯을 트리로 모은다.
// (lib/wedding/widget-script.test.ts 에서 쓴다. 앱 코드에서는 쓰지 않는다.)
import { widgetScript } from "./widget-script.ts";

export interface MockNode {
  type: "widget" | "stack" | "text" | "image" | "spacer";
  text?: string;
  symbol?: string;
  length?: number | null;
  props: Record<string, unknown>;
  children: MockNode[];
}

export interface RunOptions {
  /** 서버 응답: 할일 목록(기본)과 ?view=cal 달력. Error면 네트워크 실패. */
  data?: unknown;
  cal?: unknown;
  param?: string | null;
  family?: string | null;
  inWidget?: boolean;
  query?: Record<string, string>;
  screenWidth?: number;
  /** 앱 안 체크 목록이 뜬 뒤, 이 제목의 줄을 누른다 */
  tap?: string;
  /** ▶ 실행 때 뜨는 메뉴(Alert)에서 고를 번호(-1 = 닫기) */
  alertPick?: number;
}

export async function runWidgetScript(opts: RunOptions) {
  const { param = null, family = "accessoryRectangular", inWidget = true, query = {}, screenWidth = 393 } = opts;
  let server = opts.data;
  const posts: Record<string, unknown>[] = [];
  const texts: string[] = [];
  const symbols: string[] = [];
  const requests: string[] = [];
  let presented = "";

  const node = (type: MockNode["type"], extra: Partial<MockNode> = {}): MockNode & Record<string, unknown> => {
    const n: MockNode & Record<string, unknown> = { type, props: {}, children: [], ...extra };
    const api = {
      addText(t: string) {
        texts.push(t);
        const c = node("text", { text: t });
        n.children.push(c);
        return c;
      },
      addImage(img: { symbol?: string }) {
        const c = node("image", { symbol: img?.symbol });
        n.children.push(c);
        return c;
      },
      addSpacer(length?: number) {
        n.children.push(node("spacer", { length: length ?? null }));
      },
      addStack() {
        const c = node("stack");
        n.children.push(c);
        return c;
      },
      layoutVertically() {
        n.props.vertical = true;
      },
      layoutHorizontally() {
        n.props.vertical = false;
      },
      centerAlignContent() {
        n.props.center = true;
      },
      setPadding(t: number, l: number, b: number, r: number) {
        n.props.padding = [t, l, b, r];
      },
      centerAlignText() {},
      async presentSmall() {
        presented = "widget";
      },
      async presentMedium() {
        presented = "widget";
      },
      async presentLarge() {
        presented = "widget";
      },
    };
    // 속성 대입(font, size, backgroundColor …)은 props에 모은다.
    return new Proxy(n, {
      get(target, prop) {
        if (typeof prop === "string" && prop in api) return api[prop as keyof typeof api];
        return target[prop as string];
      },
      set(target, prop, value) {
        if (prop in target && prop !== "props") target[prop as string] = value;
        else target.props[prop as string] = value;
        return true;
      },
    });
  };

  const made: MockNode[] = [];
  class ListWidget {
    constructor() {
      const w = node("widget");
      made.push(w);
      return w as unknown as ListWidget;
    }
  }
  type Row = { cells: string[]; onSelect?: () => Promise<void> | void; isHeader?: boolean };
  let tableRows: Row[] = [];
  class UITableRow {
    cells: string[] = [];
    onSelect?: () => void;
    addText(title: string) {
      this.cells.push(title);
      return {};
    }
    addImage() {
      this.cells.push("[img]");
      return {};
    }
  }
  class UITable {
    rows: Row[] = [];
    addRow(r: Row) {
      this.rows.push(r);
    }
    removeAllRows() {
      this.rows = [];
    }
    reload() {
      tableRows = this.rows;
    }
    async present() {
      presented = "table";
      tableRows = this.rows;
    }
  }
  class Color {
    hex: string;
    alpha: number;
    constructor(hex: string, alpha = 1) {
      this.hex = hex;
      this.alpha = alpha;
    }
    static white() {
      return new Color("#ffffff");
    }
    static gray() {
      return new Color("#8e8e93");
    }
    static dynamic(light: Color) {
      return light;
    }
  }
  const font = (weight: string) => (size: number) => ({ size, weight });
  const alerts: { title: string; actions: string[] }[] = [];
  class Alert {
    title = "";
    message = "";
    actions: string[] = [];
    addAction(t: string) {
      this.actions.push(t);
    }
    addCancelAction() {}
    async presentSheet() {
      alerts.push({ title: this.title, actions: this.actions });
      return opts.alertPick ?? -1;
    }
  }
  const env = {
    Alert,
    args: { widgetParameter: param, queryParameters: query },
    config: { widgetFamily: family, runsInWidget: inWidget },
    Request: class {
      url: string;
      method = "GET";
      body = "";
      timeoutInterval = 0;
      headers = {};
      constructor(url: string) {
        this.url = url;
        requests.push(url);
      }
      async loadJSON() {
        if (this.url.includes("view=cal")) {
          if (opts.cal instanceof Error) throw opts.cal;
          return structuredClone(opts.cal);
        }
        if (this.method === "POST") {
          const b = JSON.parse(this.body);
          posts.push(b);
          const s = server as { todos: { id: number }[]; habits: { id: number }[] };
          if (s && typeof s === "object" && "todos" in s) {
            const key = b.kind === "todo" ? "todos" : "habits";
            server = { ...s, [key]: s[key].map((x) => (x.id === b.id ? { ...x, done: b.done } : x)) };
          }
        }
        if (server instanceof Error) throw server;
        return structuredClone(server);
      }
    },
    ListWidget,
    UITable,
    UITableRow,
    Safari: { open() {} },
    Color,
    Font: { systemFont: font("regular"), boldSystemFont: font("bold"), mediumSystemFont: font("medium") },
    Size: class {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
    },
    Device: { screenSize: () => ({ width: screenWidth, height: 852 }) },
    SFSymbol: { named: (n: string) => (symbols.push(n), { image: { symbol: n } }) },
    Script: { setWidget() {}, complete() {}, name: () => "할일 위젯" },
  };
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  const source = widgetScript("https://x.test", "TOKEN_abc-123");
  await new AsyncFunction(...Object.keys(env), source)(...Object.values(env));
  if (opts.tap) {
    const row = tableRows.find((r) => r.cells.includes(opts.tap!));
    if (!row?.onSelect) throw new Error(`줄 '${opts.tap}'을 누를 수 없음`);
    await row.onSelect();
  }
  const list = tableRows.filter((r) => !r.isHeader).map((r) => r.cells.join(" "));
  return { texts, symbols, widget: made[0], url: made[0]?.props.url as string | undefined, presented, list, posts, requests, alerts };
}
