// 「不用記帳」的 iPhone 小工具，用 Scriptable 執行。
// 小工具的 Parameter：沒填就顯示自己的預算。有新增分頁時，填那個分頁的名稱。
// 也可以填：扣款、動態、投資。
// 第一次在 Scriptable 點這個程式時，會請你填自己的網站網址，例如 https://你的名稱.workers.dev
// 網址開頭要有 https://，結尾不要加斜線。網址與鑰匙只存在這支手機的鑰匙圈，不要寫進這個檔案。
"use strict";

const KEY_SITE = "all-set-widget-site";
const KEY_ID = "all-set-widget-id";
const KEY_SECRET = "all-set-widget-secret";
const KEY_CACHE = "all-set-widget-cache";
const KEY_MASK = "all-set-widget-mask";
const REFRESH_MINUTES = 30;
const FIXED_VIEWS = ["扣款", "動態", "投資"];

// 固定用淺色，手機切成深色模式也一樣。
const PAPER = new Color("#fbfaf6");
const INK = new Color("#15272e");
const SUBTLE = new Color("#4d5d66");
const STEEL = new Color("#2f6675");
const CORAL = new Color("#a33d29");
const GREEN = new Color("#2f6f3f");
const CLEAR = new Color("#ffffff", 0);
/** 還能花的比例對應的水色：越少越紅，越滿越藍。 */
const LEVELS = [
  [0, "#e58570"],
  [0.2, "#f0a78e"],
  [0.38, "#f5cdaf"],
  [0.5, "#f3e3c3"],
  [0.6, "#cfe3d9"],
  [0.75, "#a3d2da"],
  [1, "#6fb6d0"],
];
const SAND = ["#f8f1e3", "#ecdcbc"];
const BASKET = "#4f91a1";
const SPENT = "#e0e4cf";
const TINTS = {
  moss: "#6f8d38",
  coral: "#b75b45",
  steel: "#3e7c8b",
  ochre: "#a8761f",
  plum: "#8f5674",
  slate: "#5b6b76",
};

/** 遮住金額只記在這支手機，五個小工具一起生效；百分比和水位照常顯示。 */
let masked = Keychain.contains(KEY_MASK);
function toggleMask() {
  masked = !masked;
  if (masked) Keychain.set(KEY_MASK, "1");
  else Keychain.remove(KEY_MASK);
}

const money = (value) => {
  if (masked) return "••••";
  const amount = Math.round(Math.abs(value));
  return `$${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
};
const day = (date) =>
  `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const monthName = (date) => `${Number(date.slice(5, 7))} 月`;
const clock = (iso) => {
  const date = new Date(iso);
  const time = `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
  return new Date().toDateString() === date.toDateString()
    ? time
    : `${date.getMonth() + 1}/${date.getDate()} ${time}`;
};

/** 名稱太長會把右邊的金額擠掉，先截短；全形字算 2，半形算 1。 */
function clip(value, limit) {
  let used = 0;
  let kept = "";
  for (const letter of value) {
    used += letter.codePointAt(0) > 0x2e80 ? 2 : 1.2;
    if (used > limit) return `${kept.trim()}…`;
    kept += letter;
  }
  return kept;
}
/** 銀行明細後面有自己寫的備註時，備註比較看得懂。 */
const readable = (title) => title.split("　").at(-1).trim() || title;

// ---- 讀資料 ----

class KeyError extends Error {}

/** 讀出這支手機已存的網站網址；還沒填時回傳空字串。 */
function currentSite() {
  if (!Keychain.contains(KEY_SITE)) return "";
  return Keychain.get(KEY_SITE).replace(/\/+$/, "");
}

async function fetchSite(path) {
  const call = new Request(`${currentSite()}${path}`);
  call.headers = {
    "CF-Access-Client-Id": Keychain.get(KEY_ID),
    "CF-Access-Client-Secret": Keychain.get(KEY_SECRET),
  };
  call.timeoutInterval = 20;
  // 鑰匙沒通過時會被轉到登入頁；不跟過去。
  call.onRedirect = () => null;
  const body = await call.loadString();
  const status = call.response.statusCode;
  if ([301, 302, 303, 307, 401, 403].includes(status)) throw new KeyError();
  if (status !== 200) throw new Error(`網站回應 ${status}`);
  return body;
}
const request = async () => JSON.parse(await fetchSite("/api/widget"));

/** 讀不到時用上次的資料，並標出是什麼時候的。 */
async function load() {
  try {
    const data = await request();
    Keychain.set(
      KEY_CACHE,
      JSON.stringify({ at: new Date().toISOString(), data }),
    );
    return { data, staleAt: null };
  } catch (error) {
    if (error instanceof KeyError || !Keychain.contains(KEY_CACHE)) throw error;
    const saved = JSON.parse(Keychain.get(KEY_CACHE));
    return { data: saved.data, staleAt: saved.at };
  }
}

// ---- 畫面 ----

function write(parent, value, font, ink = INK) {
  const text = parent.addText(value);
  text.font = font;
  text.textColor = ink;
  text.lineLimit = 1;
  text.minimumScaleFactor = 0.6;
  return text;
}
const regular = (size) => Font.regularSystemFont(size);
const semibold = (size) => Font.semiboldSystemFont(size);
const bold = (size) => Font.boldSystemFont(size);

function addRow(parent) {
  const row = parent.addStack();
  row.centerAlignContent();
  return row;
}
function spread(row) {
  row.addSpacer(8);
  row.addSpacer();
}

function mix(from, to, amount) {
  const part = (hex, index) =>
    parseInt(hex.slice(index * 2 + 1, index * 2 + 3), 16);
  return `#${[0, 1, 2]
    .map((index) =>
      Math.round(
        part(from, index) + (part(to, index) - part(from, index)) * amount,
      )
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
function levelColor(share) {
  const at = Math.max(0, Math.min(1, share));
  const upper = Math.max(
    1,
    LEVELS.findIndex(([stop]) => at <= stop),
  );
  const [low, from] = LEVELS[upper - 1];
  const [high, to] = LEVELS[upper];
  return mix(from, to, (at - low) / (high - low));
}

// ---- 圖示 ----

/** 由上往下比對，先符合的先用。 */
const ICONS = [
  [/加油|停車/, "fuelpump.fill", "steel"],
  [/交通|悠遊|高鐵|台鐵|捷運/, "car.fill", "steel"],
  [/咖啡|餐|外食|食/, "fork.knife", "coral"],
  [/超市|日用/, "cart.fill", "moss"],
  [/網購|寶寶/, "shippingbox.fill", "plum"],
  [/購物/, "bag.fill", "plum"],
  [/旅遊|機票|飯店/, "airplane", "ochre"],
  [/醫療/, "cross.case.fill", "coral"],
  [/房|居住/, "house.fill", "ochre"],
  [/Netflix|YouTube|影音|娛樂/i, "play.rectangle.fill", "coral"],
  [/保險|產險|人壽/, "umbrella.fill", "steel"],
  [/稅/, "building.columns.fill", "slate"],
  [/電信|Tello/i, "phone.fill", "steel"],
  [/繳費|電費|水費|瓦斯/, "bolt.fill", "moss"],
  [/軟體|訂閱/, "app.fill", "ochre"],
  [/手續費|回饋|利息/, "percent", "slate"],
  [/提款/, "banknote.fill", "moss"],
  [/薪|收入/, "banknote.fill", "steel"],
  [/投資|股/, "chart.line.uptrend.xyaxis", "ochre"],
  [/孝親|捐款|人情|禮/, "heart.fill", "coral"],
  [/教育|書/, "book.fill", "plum"],
  [/家庭/, "house.fill", "moss"],
  [/轉帳/, "arrow.left.arrow.right", "steel"],
];
const iconOf = (name, fallback) => {
  const found = ICONS.find(([pattern]) => pattern.test(name));
  return found ? found.slice(1) : fallback;
};

function badge(parent, [name, tint], size) {
  const disc = addRow(parent);
  disc.size = new Size(size, size);
  disc.cornerRadius = size / 2;
  disc.backgroundColor = new Color(TINTS[tint], 0.16);
  const symbol = SFSymbol.named(name) || SFSymbol.named("circle.fill");
  symbol.applyFont(semibold(size * 0.5));
  disc.addSpacer();
  const image = disc.addImage(symbol.image);
  image.imageSize = new Size(size * 0.54, size * 0.54);
  image.tintColor = new Color(TINTS[tint]);
  image.applyFittingContentMode();
  disc.addSpacer();
}

// ---- 背景與長條 ----

function canvas(width, height) {
  const context = new DrawContext();
  context.size = new Size(width, height);
  context.opaque = false;
  context.respectScreenScale = true;
  return context;
}

/** DrawContext 沒有漸層，一條一條疊出來。 */
function shade(context, width, top, bottom, from, to) {
  const start = Math.round(top);
  const steps = Math.max(1, Math.round(bottom) - start);
  for (let index = 0; index < steps; index += 1) {
    context.setFillColor(new Color(mix(from, to, index / steps)));
    context.fillRect(new Rect(0, start + index, width, 1));
  }
}

function waveLine(width, level, height, length, phase) {
  const points = [];
  for (let x = 0; x <= width + 2; x += 3)
    points.push(
      new Point(
        x,
        level +
          height * Math.sin((x / length) * Math.PI * 2 + phase) +
          height * 0.35 * Math.sin((x / length) * 4.4 + phase * 2),
      ),
    );
  return points;
}

/**
 * 主角區的背景：淡淡的圓，加上水面。水面的平均高度就是 share，不另外墊高。
 * share 為 null 時沒有水，用米色。
 */
function scene(width, height, share, options = {}) {
  const { sun = 1, wave = 5, pane = width } = options;
  const context = canvas(width, height);
  const tone = share === null ? null : levelColor(share);
  shade(
    context,
    pane,
    0,
    height,
    tone ? mix(tone, "#ffffff", 0.88) : SAND[0],
    tone ? mix(tone, "#ffffff", 0.7) : SAND[1],
  );
  for (const [radius, strength] of [
    [104, 0.2],
    [62, 0.42],
  ]) {
    const size = radius * sun;
    context.setFillColor(new Color("#ffffff", strength));
    context.fillEllipse(
      new Rect(pane - 66 * sun - size, 72 * sun - size, size * 2, size * 2),
    );
  }
  if (tone && share > 0) {
    const level = height * (1 - Math.min(1, share));
    const fill = (points, ink, strength) => {
      const body = new Path();
      body.move(new Point(0, height));
      for (const point of points) body.addLine(point);
      body.addLine(new Point(width + 2, height));
      body.closeSubpath();
      context.addPath(body);
      context.setFillColor(new Color(ink, strength));
      context.fillPath();
    };
    fill(waveLine(width, level - wave, wave, pane * 0.72, 0.6), tone, 0.28);
    const front = waveLine(width, level, wave * 0.8, pane * 0.86, 4.4);
    fill(front, tone, 1);
    shade(
      context,
      pane,
      Math.min(height - 1, level + wave * 1.2),
      height,
      tone,
      mix(tone, "#24404c", 0.03),
    );
    const crest = new Path();
    crest.move(front[0]);
    for (const point of front.slice(1)) crest.addLine(point);
    context.addPath(crest);
    context.setStrokeColor(new Color("#ffffff", 0.55));
    context.setLineWidth(1);
    context.strokePath();
  }
  if (pane < width) {
    context.setFillColor(PAPER);
    context.fillRect(new Rect(pane, 0, width - pane, height));
  }
  return context.getImage();
}

function bar(parent, width, height, parts) {
  const context = canvas(width, height);
  for (const { from, to, ink, strength = 1 } of parts) {
    if (to - from <= 0) continue;
    const path = new Path();
    const radius = Math.min(height, to - from) / 2;
    path.addRoundedRect(new Rect(from, 0, to - from, height), radius, radius);
    context.addPath(path);
    context.setFillColor(new Color(ink, strength));
    context.fillPath();
  }
  const image = parent.addImage(context.getImage());
  image.imageSize = new Size(width, height);
}

/** 上半部的主角區，左右滿版；圖比最寬的小工具寬一點，兩側裁掉。 */
function hero(widget, height, share) {
  const box = widget.addStack();
  box.layoutVertically();
  box.size = new Size(0, height);
  box.backgroundImage = scene(372, height, share);
  box.setPadding(16, 20, 13, 20);
  return box;
}

/** 點眼睛會打開 Scriptable 切換；小尺寸的小工具只能有一個點擊動作，不放。 */
function eye(row) {
  const button = addRow(row);
  button.size = new Size(56, 26);
  const link = URLScheme.forRunningScript();
  button.url = `${link}${link.includes("?") ? "&" : "?"}mask=toggle`;
  button.addSpacer(8);
  const symbol = SFSymbol.named(masked ? "eye.slash.fill" : "eye.fill");
  symbol.applyFont(semibold(14));
  const image = button.addImage(symbol.image);
  image.imageSize = new Size(20, 14);
  image.tintColor = SUBTLE;
  button.addSpacer();
}

function header(parent, title, note, family) {
  const row = addRow(parent);
  write(row, title, semibold(15));
  if (family !== "small") eye(row);
  spread(row);
  write(row, note, regular(13));
}

/** 主角區下面的清單；每列之間平均分配，不同手機的高度都排得滿。 */
function listBox(widget) {
  const box = widget.addStack();
  box.layoutVertically();
  box.setPadding(10, 20, 12, 20);
  return box;
}

function headline(budget) {
  if (budget.left === null)
    return { label: "已經花了", value: money(budget.spent), ink: INK };
  if (budget.left < 0)
    return { label: "花超過了", value: money(budget.left), ink: CORAL };
  const share = budget.ready > 0 ? budget.left / budget.ready : 0;
  const shown = Math.min(100, Math.round(share * 100));
  return {
    label: `還能花 ${budget.left > 0 ? Math.max(1, shown) : 0}%`,
    value: money(budget.left),
    ink: INK,
  };
}

function chosenTab(data, asked) {
  const tabs = data.tabs || [];
  const named = tabs.find((tab) => tab.name === asked || tab.id === asked);
  const id = named ? named.id : data.defaultOwner;
  return {
    id,
    name: tabs.find((tab) => tab.id === id)?.name || "",
    many: tabs.length > 1,
    budget: data.budgets[id],
  };
}

function drawBudget(widget, { data, staleAt }, asked, family) {
  const chosen = chosenTab(data, asked);
  const budget = chosen.budget;
  if (!budget) return drawMessage(widget, "看不到這份預算。");
  const title = chosen.many
    ? `${monthName(data.today)} ${chosen.name}`
    : monthName(data.today);
  const note = staleAt
    ? `${clock(staleAt)} 的資料`
    : `還有 ${data.daysLeft} 天`;
  const { label, value, ink } = headline(budget);
  const share =
    budget.left === null
      ? null
      : budget.ready > 0
        ? Math.max(0, budget.left / budget.ready)
        : 0;
  const perDay =
    budget.perDay === null
      ? ""
      : `一天 ${money(budget.left < 0 ? 0 : budget.perDay)}`;
  const rows = budget.rows.map((row) => ({
    name: row.name,
    left: row.left,
    icon: iconOf(row.name, ["tag.fill", "slate"]),
    share:
      row.left === null || row.ready <= 0
        ? null
        : Math.max(0, Math.min(1, row.left / row.ready)),
    text:
      row.left === null
        ? money(row.spent)
        : `${row.left < 0 ? "超過" : "剩"} ${money(row.left)}`,
    // 籃子只是記錄，單一籃子超過不用紅字。
    ink: row.left !== null && row.left < 0 ? SUBTLE : INK,
  }));
  const summary = (parent, size) => {
    const row = addRow(parent);
    write(row, title, semibold(14));
    if (family !== "small") eye(row);
    parent.addSpacer();
    write(parent, label, semibold(13));
    write(parent, value, bold(size), ink);
    parent.addSpacer();
    write(parent, [perDay, note].filter(Boolean).join("，"), regular(13));
  };

  if (family === "small") {
    widget.backgroundImage = scene(170, 170, share, { sun: 0.62, wave: 4 });
    widget.setPadding(15, 16, 13, 12);
    summary(widget, 34);
    return;
  }
  if (family === "medium") {
    widget.backgroundImage = scene(364, 171, share, {
      sun: 0.62,
      wave: 4,
      pane: 178,
    });
    widget.setPadding(15, 18, 13, 18);
    const body = widget.addStack();
    const left = body.addStack();
    left.layoutVertically();
    left.size = new Size(144, 0);
    summary(left, 34);
    body.addSpacer(24);
    const right = body.addStack();
    right.layoutVertically();
    const measured = rows.some((row) => row.left !== null);
    write(right, measured ? "各類還剩" : "花到哪裡", regular(12), SUBTLE);
    right.addSpacer();
    for (const row of rows.slice(0, 4)) {
      const item = addRow(right);
      // 籃子名稱比較長時，中尺寸不放圖示才寫得下。
      if (!rows.some((item) => item.left !== null)) {
        badge(item, row.icon, 24);
        item.addSpacer(8);
      }
      write(item, clip(row.name.split("與")[0], 8), regular(14));
      item.addSpacer(4);
      item.addSpacer();
      write(
        item,
        row.left !== null && row.left >= 0 ? money(row.left) : row.text,
        semibold(14),
        row.ink,
      );
      right.addSpacer();
    }
    return;
  }

  const wide = rows.some((row) => row.left !== null);
  const top = hero(widget, wide ? 150 : 178, share);
  header(top, title, note);
  top.addSpacer();
  write(top, label, semibold(14));
  write(top, value, bold(wide ? 40 : 48), ink);
  top.addSpacer();
  const foot = addRow(top);
  write(foot, perDay || " ", semibold(13));
  spread(foot);
  if (share !== null)
    write(
      foot,
      budget.referenceMonth
        ? `用 ${monthName(budget.referenceMonth)}的 ${money(budget.ready)} 來比`
        : `共 ${money(budget.ready)}`,
      regular(13),
    );

  const list = listBox(widget);
  if (wide) {
    for (const row of rows.slice(0, 5)) {
      const item = addRow(list);
      badge(item, row.icon, 24);
      item.addSpacer(9);
      write(item, clip(row.name, 14), regular(14));
      spread(item);
      if (row.share !== null) {
        bar(item, 72, 8, [
          { from: 0, to: 72, ink: SPENT },
          { from: 0, to: Math.round(72 * row.share), ink: BASKET },
        ]);
        item.addSpacer(8);
      }
      const amount = item.addStack();
      amount.size = new Size(82, 0);
      amount.addSpacer();
      write(amount, row.text, semibold(14), row.ink);
      list.addSpacer();
    }
  } else {
    write(list, "花到哪裡", regular(13), SUBTLE);
    list.addSpacer();
    for (let index = 0; index < Math.min(4, rows.length); index += 2) {
      const pair = addRow(list);
      for (const row of rows.slice(index, index + 2)) {
        const cell = addRow(pair);
        cell.size = new Size(146, 0);
        badge(cell, row.icon, 32);
        cell.addSpacer(9);
        const words = cell.addStack();
        words.layoutVertically();
        write(words, row.name, regular(12), SUBTLE);
        write(words, row.text, semibold(16), row.ink);
        cell.addSpacer();
      }
      pair.addSpacer();
      list.addSpacer();
    }
  }
  const next = data.upcoming.find((row) => row.owner === chosen.id);
  if (!next) return;
  const line = addRow(list);
  badge(line, upcomingIcon(next), 22);
  line.addSpacer(8);
  write(
    line,
    `${next.late ? "過了還沒扣" : "下一筆"} ${day(next.date)} ${clip(next.name, 20)}`,
    regular(13),
    next.late ? CORAL : SUBTLE,
  );
  spread(line);
  write(
    line,
    next.amount === null ? "不固定" : money(next.amount),
    semibold(14),
  );
}

const tabName = (data, owner) =>
  (data.tabs || []).find((tab) => tab.id === owner)?.name || "";
const upcomingIcon = (row) =>
  row.kind === "card"
    ? ["creditcard.fill", "plum"]
    : iconOf(
        row.name,
        row.kind === "transfer"
          ? ["arrow.left.arrow.right", "steel"]
          : ["arrow.triangle.2.circlepath", "ochre"],
      );

/** 小、中尺寸整張米色；一列一筆。 */
function drawRows(widget, title, note, rows, family) {
  widget.backgroundImage =
    family === "small"
      ? scene(170, 170, null, { sun: 0.62 })
      : scene(364, 171, null, { sun: 0.8 });
  widget.setPadding(15, family === "small" ? 14 : 18, 12, 16);
  header(widget, title, family === "small" ? "" : note, family);
  widget.addSpacer();
  for (const row of rows.slice(0, 4)) {
    const item = addRow(widget);
    if (family === "medium") {
      badge(item, row.icon, 22);
      item.addSpacer(9);
    }
    write(
      item,
      clip(row.name, family === "small" ? 9 : 22),
      family === "small" ? regular(13) : semibold(14),
    );
    if (family === "medium") {
      item.addSpacer(8);
      write(item, row.date, regular(12), SUBTLE);
    }
    item.addSpacer(6);
    item.addSpacer();
    write(item, row.amount, semibold(family === "small" ? 13 : 14), row.ink);
    if (family === "small") widget.addSpacer();
    else widget.addSpacer(4);
  }
}

function drawUpcoming(widget, { data, staleAt }, family) {
  const note = staleAt ? `${clock(staleAt)} 的資料` : "一個月內";
  const rows = data.upcoming.map((row) => ({
    date: day(row.date),
    name: row.name,
    icon: upcomingIcon(row),
    note: row.late
      ? "日子過了還沒看到"
      : `${(data.tabs || []).length > 1 ? tabName(data, row.owner) : ""}${row.kind === "transfer" ? "，要轉帳" : ""}`.replace(
          /^，/,
          "",
        ),
    late: row.late,
    amount: row.amount === null ? "不固定" : money(row.amount),
    ink: row.late ? CORAL : INK,
  }));
  if (family !== "large")
    return rows.length
      ? drawRows(widget, "接下來要扣", note, rows, family)
      : drawMessage(widget, "一個月內沒有要扣的。");
  const top = hero(widget, 116, null);
  header(top, "接下來要扣", note);
  top.addSpacer();
  const [first, ...rest] = rows;
  if (!first) {
    write(top, "一個月內沒有要扣的。", regular(15));
    top.addSpacer();
    return widget.addSpacer();
  }
  const lead = addRow(top);
  const leaf = lead.addStack();
  leaf.layoutVertically();
  leaf.size = new Size(44, 48);
  leaf.cornerRadius = 9;
  leaf.backgroundColor = new Color("#ffffff");
  for (const [text, font, ink, height, ground] of [
    [
      `${first.date.split("/")[0]} 月`,
      semibold(11),
      new Color("#ffffff"),
      17,
      new Color(TINTS.coral),
    ],
    [first.date.split("/")[1], bold(20), INK, 31, CLEAR],
  ]) {
    const part = addRow(leaf);
    part.size = new Size(44, height);
    part.backgroundColor = ground;
    part.addSpacer();
    write(part, text, font, ink);
    part.addSpacer();
  }
  lead.addSpacer(12);
  const words = lead.addStack();
  words.layoutVertically();
  write(words, clip(first.name, 18), semibold(17));
  words.addSpacer(2);
  write(
    words,
    first.note,
    first.late ? semibold(13) : regular(13),
    first.late ? CORAL : SUBTLE,
  );
  spread(lead);
  write(lead, first.amount, bold(24), first.ink);
  drawDetails(widget, rest.slice(0, 5), (row) => row.date);
}

/** 圖示、名稱與說明、金額；有 lead 時最前面多一欄日期。 */
function drawDetails(widget, rows, lead) {
  const list = listBox(widget);
  for (const row of rows) {
    const item = addRow(list);
    if (lead) {
      const date = item.addStack();
      date.size = new Size(38, 0);
      write(date, lead(row), semibold(13), SUBTLE);
      date.addSpacer();
    }
    badge(item, row.icon, 30);
    item.addSpacer(10);
    const words = item.addStack();
    words.layoutVertically();
    write(words, clip(row.name, lead ? 20 : 24), semibold(14));
    write(words, row.note, regular(12), row.late ? CORAL : SUBTLE);
    spread(item);
    write(item, row.amount, semibold(15), row.ink);
    list.addSpacer();
  }
}

function drawActivity(widget, { data, staleAt }, family) {
  const at = staleAt || data.syncedAt;
  const note = at ? `${clock(at)} 更新` : "";
  const totals = [
    ["今天花了", data.spending.today],
    ["這個月花了", data.spending.month],
  ];
  if (family === "small") {
    widget.backgroundImage = scene(170, 170, null, { sun: 0.62 });
    widget.setPadding(15, 16, 13, 12);
    write(widget, "最新動態", semibold(14));
    for (const [index, [label, value]] of totals.entries()) {
      widget.addSpacer();
      write(widget, label, regular(13), SUBTLE);
      write(widget, money(value), bold(index ? 20 : 28));
    }
    return;
  }
  const rows = data.activity.map((row) => {
    const date = row.date === data.today ? "今天" : day(row.date);
    return {
      date,
      name: readable(row.title),
      icon: iconOf(row.category, iconOf(row.title, ["tag.fill", "slate"])),
      note: [date, [row.account, row.category].filter(Boolean).join("，")]
        .filter(Boolean)
        .join("，"),
      amount: `${row.amount < 0 ? "−" : "+"}${money(row.amount)}`,
      ink: row.amount < 0 ? INK : STEEL,
    };
  });
  if (family === "medium")
    return rows.length
      ? drawRows(widget, "最新動態", note, rows, family)
      : drawMessage(widget, "這個月還沒有收支。");
  const top = hero(widget, 116, null);
  header(top, "最新動態", note);
  top.addSpacer();
  const line = top.addStack();
  for (const [label, value] of totals) {
    const cell = line.addStack();
    cell.layoutVertically();
    write(cell, label, regular(13));
    write(cell, money(value), bold(30));
    line.addSpacer();
  }
  if (rows.length === 0) return drawMessage(widget, "這個月還沒有收支。");
  drawDetails(widget, rows.slice(0, 5), null);
}

const signed = (value) =>
  masked ? money(value) : `${Math.round(value) < 0 ? "−" : "+"}${money(value)}`;
const percent = (value) =>
  `${value < 0 ? "−" : "+"}${Math.abs(value).toFixed(Math.abs(value) < 100 ? 1 : 0)}%`;
// 台灣股市的習慣：賺紅、賠綠。
const gainInk = (value) => (Math.round(value) < 0 ? GREEN : CORAL);

/** 只放賺賠，不放總市值。 */
function drawInvestments(widget, { data, staleAt }, family) {
  const held = data.investments;
  if (!held) return drawMessage(widget, "還沒有持股。");
  const total = held.performance;
  if (!total)
    return drawMessage(widget, "先到網站的資產頁，在證券戶按「填成本」。");
  const note = staleAt
    ? `${clock(staleAt)} 的資料`
    : held.day
      ? `${clock(held.day.quotedAt)} 股價`
      : `${day(held.asOf)} 收盤`;
  const missing = total.total - total.counted;
  const today = held.day ? `當天 ${signed(held.day.change)}` : "";
  // 沒填齊時標題就寫明只算幾檔，才不會看成全部的績效。
  const label = missing
    ? `未實現損益，只算 ${total.counted} 檔`
    : `${total.estimated ? "約略" : ""}未實現損益`;
  const aside = missing ? `還有 ${missing} 檔沒填成本` : today;
  const gain = gainInk(total.pnl);
  if (family === "small") {
    widget.backgroundImage = scene(170, 170, null, { sun: 0.62 });
    widget.setPadding(15, 16, 13, 12);
    write(widget, "投資績效", semibold(14));
    widget.addSpacer();
    write(widget, label, regular(13));
    write(widget, percent(total.percent), bold(32), gain);
    write(widget, signed(total.pnl), semibold(17), gain);
    widget.addSpacer();
    write(widget, aside || note, regular(12), SUBTLE);
    return;
  }
  // 長條以漲跌最多的那檔為滿格。
  const most = Math.max(
    1,
    ...held.holdings.map((row) => Math.abs(row.percent)),
  );
  const holding = (parent, row, size) => {
    const item = addRow(parent);
    write(item, clip(row.name, size > 80 ? 13 : 11), regular(14));
    spread(item);
    const reach = Math.max(3, (Math.abs(row.percent) / most) * (size / 2));
    const loss = Math.round(row.pnl) < 0;
    bar(item, size, 8, [
      { from: 0, to: size, ink: "#1f2933", strength: 0.09 },
      {
        from: loss ? size / 2 - reach : size / 2,
        to: loss ? size / 2 : size / 2 + reach,
        ink: loss ? "#2f6f3f" : "#b5452f",
      },
    ]);
    for (const [text, width, font, ink] of [
      [signed(row.pnl), 72, regular(13), SUBTLE],
      [percent(row.percent), 62, semibold(14), gainInk(row.pnl)],
    ]) {
      const cell = item.addStack();
      cell.size = new Size(width, 0);
      cell.addSpacer();
      write(cell, text, font, ink);
    }
  };
  const lead = (parent, size) => {
    const row = addRow(parent);
    write(row, signed(total.pnl), bold(size), gain);
    row.addSpacer(10);
    write(row, percent(total.percent), semibold(size > 30 ? 17 : 15), gain);
    row.addSpacer();
    return row;
  };
  if (family === "medium") {
    widget.backgroundImage = scene(364, 171, null, { sun: 0.8 });
    widget.setPadding(14, 18, 10, 18);
    header(widget, "投資績效", note);
    widget.addSpacer();
    const row = lead(widget, 24);
    if (aside) write(row, aside, regular(12), SUBTLE);
    widget.addSpacer();
    for (const stock of held.holdings.slice(0, 3)) {
      holding(widget, stock, 64);
      widget.addSpacer(4);
    }
    return;
  }
  const top = hero(widget, 142, null);
  header(top, "投資績效", note);
  top.addSpacer();
  write(top, label, regular(14));
  lead(top, 40);
  top.addSpacer();
  write(top, aside || `${total.total} 檔合計`, regular(13));
  const list = listBox(widget);
  for (const row of held.holdings.slice(0, 6)) {
    holding(list, row, 74);
    list.addSpacer();
  }
}

function drawMessage(widget, message) {
  widget.addSpacer();
  const box = widget.addStack();
  box.setPadding(0, 20, 0, 20);
  const text = box.addText(message);
  text.font = regular(14);
  text.textColor = INK;
  widget.addSpacer();
}

async function build(view, family) {
  const widget = new ListWidget();
  widget.backgroundColor = PAPER;
  widget.setPadding(0, 0, 0, 0);
  widget.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60_000);
  if (!currentSite()) {
    drawMessage(
      widget,
      "先打開 Scriptable，點一下這個程式，填上自己的網站網址。",
    );
    return widget;
  }
  if (!Keychain.contains(KEY_ID) || !Keychain.contains(KEY_SECRET)) {
    drawMessage(widget, "先打開 Scriptable，點一下這個程式，把鑰匙貼進去。");
    return widget;
  }
  try {
    const loaded = await load();
    const page = { 動態: "activity", 投資: "assets" }[view] || "budget";
    widget.url = `${currentSite()}/#/${page}`;
    if (view === "扣款") drawUpcoming(widget, loaded, family);
    else if (view === "動態") drawActivity(widget, loaded, family);
    else if (view === "投資") drawInvestments(widget, loaded, family);
    else drawBudget(widget, loaded, view, family);
  } catch (error) {
    drawMessage(
      widget,
      error instanceof KeyError
        ? "鑰匙沒有通過。打開 Scriptable 點一下這個程式，重新貼一次。"
        : "暫時連不上網站，等一下會再試。",
    );
  }
  return widget;
}

// ---- 在 App 裡執行：設定鑰匙、看預覽 ----

/** 從 Cloudflare 複製時，前面常常帶著標頭名稱。 */
const clean = (value) =>
  value
    .trim()
    .replace(/^CF-Access-Client-(Id|Secret)\s*:\s*/i, "")
    .trim();

async function tell(title, message) {
  const alert = new Alert();
  alert.title = title;
  alert.message = message;
  alert.addAction("好");
  await alert.presentAlert();
}

/** 把使用者填的網址收成 https://主機 這種形式；不合格就回傳空字串。 */
function normalizeSite(value) {
  const site = String(value || "")
    .trim()
    .replace(/\/+$/, "");
  try {
    const url = new URL(site);
    if (url.protocol !== "https:" || !url.hostname) return "";
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

async function askForSite() {
  const alert = new Alert();
  alert.title = "填寫網站網址";
  alert.message =
    "請填你自己部署後的網站網址，開頭要有 https://，結尾不要加斜線。例如 https://你的名稱.workers.dev 。網址只會存在這支手機。";
  alert.addTextField("https://你的名稱.workers.dev", currentSite());
  alert.addAction("儲存");
  alert.addCancelAction("取消");
  if ((await alert.presentAlert()) === -1) return false;
  const site = normalizeSite(alert.textFieldValue(0));
  if (!site) {
    await tell(
      "網址不對",
      "請填完整網址，開頭要有 https://，例如 https://你的名稱.workers.dev 。",
    );
    return false;
  }
  Keychain.set(KEY_SITE, site);
  return true;
}

async function askForKeys() {
  const alert = new Alert();
  alert.title = "貼上鑰匙";
  alert.message =
    "Cloudflare 的 Client ID 和 Client Secret，只會存在這支手機。";
  alert.addTextField("Client ID");
  alert.addSecureTextField("Client Secret");
  alert.addAction("儲存");
  alert.addCancelAction("取消");
  if ((await alert.presentAlert()) === -1) return false;
  const id = clean(alert.textFieldValue(0));
  const secret = clean(alert.textFieldValue(1));
  if (!id || !secret) {
    await tell("少了一個", "兩個欄位都要貼。");
    return false;
  }
  Keychain.set(KEY_ID, id);
  Keychain.set(KEY_SECRET, secret);
  try {
    await request();
    await tell("接上了", "可以到主畫面加小工具了。");
    return true;
  } catch (error) {
    await tell(
      "還沒接上",
      error instanceof KeyError
        ? "鑰匙沒有通過：可能貼錯，或 Cloudflare 還沒放行這把鑰匙。"
        : `連不上網站：${error.message}`,
    );
    return false;
  }
}

/** 從自己的網站抓新版，蓋掉這個檔案；鑰匙在鑰匙圈，不受影響。 */
async function update() {
  try {
    const code = await fetchSite("/all-set-widget.js");
    if (!code.startsWith("// 「不用記帳」的 iPhone 小工具")) throw new Error();
    const files = module.filename.includes("Mobile Documents")
      ? FileManager.iCloud()
      : FileManager.local();
    files.writeString(module.filename, code);
    await tell("更新好了", "關掉再點一次，就是新版。");
  } catch {
    await tell("沒有更新", "暫時抓不到新版，原本的還可以用。");
  }
}

async function openInApp() {
  if (!currentSite()) {
    if (!(await askForSite())) return;
  }
  if (!Keychain.contains(KEY_ID) || !Keychain.contains(KEY_SECRET)) {
    if (!(await askForKeys())) return;
  }
  const views = ["預算", ...FIXED_VIEWS];
  const menu = new Alert();
  menu.title = "不用記帳";
  for (const view of views) menu.addAction(`預覽：${view}`);
  menu.addAction(masked ? "顯示金額" : "遮住金額");
  menu.addAction("更新到最新版");
  menu.addAction("重新填網站網址");
  menu.addAction("重新貼鑰匙");
  menu.addDestructiveAction("從這支手機移除鑰匙");
  menu.addCancelAction("關閉");
  const choice = await menu.presentSheet();
  if (choice === -1) return;
  if (choice < views.length) {
    await (
      await build(views[choice] === "預算" ? "" : views[choice], "large")
    ).presentLarge();
    return;
  }
  if (choice === views.length) {
    toggleMask();
    await tell(
      masked ? "金額遮住了" : "金額會顯示",
      "回到主畫面，小工具刷新後就會換。",
    );
    return;
  }
  if (choice === views.length + 1) {
    await update();
    return;
  }
  if (choice === views.length + 2) {
    await askForSite();
    return;
  }
  if (choice === views.length + 3) {
    await askForKeys();
    return;
  }
  for (const key of [KEY_ID, KEY_SECRET, KEY_CACHE, KEY_MASK])
    if (Keychain.contains(key)) Keychain.remove(key);
}

if (config.runsInWidget) {
  const asked = String(args.widgetParameter || "").trim();
  Script.setWidget(
    await build(
      FIXED_VIEWS.includes(asked) ? asked : asked === "預算" ? "" : asked,
      config.widgetFamily || "large",
    ),
  );
} else if (args.queryParameters?.mask === "toggle") {
  toggleMask();
} else {
  await openInApp();
}
Script.complete();
