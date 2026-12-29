import type {
  BudgetAccount,
  BudgetOwner,
  BudgetOwnerMonth,
  BudgetPotMonth,
} from "@taiwan-fin-hub/shared";

export interface FlowSource {
  id: string;
  name: string;
  amount: number;
  /** 已經進來的部分，不超過 amount。 */
  done: number;
}

export interface FlowItem extends FlowSource {
  /** 轉到哪裡；留在原帳戶時為 null。done 是已轉出或已花掉的部分。 */
  to: string | null;
  /** 實際轉出或花掉的金額，花超過時會大於 amount。 */
  actual: number;
  /** 每月幾號轉出或扣款。 */
  day: number | null;
  /** 沒有轉給家庭、直接用自己的帳戶付掉的家用。 */
  direct: boolean;
}

/** fixed 每月固定要付的、personal 自己花的、saving 投資理財、advance 先幫家庭付的。 */
type SpendGroupId = "fixed" | "personal" | "saving" | "advance";
/** 分配地圖以帳戶名稱分類；還沒分配的一律是 rest。 */
export type FlowGroupId = string;
export const REST_GROUP = "rest";

export interface FlowGroup {
  id: FlowGroupId;
  name: string;
  amount: number;
  done: number;
  items: FlowItem[];
}

export interface BudgetFlow {
  /** 還沒分配的月份沒有預計金額，改畫實際花掉和轉出去的。 */
  planned: boolean;
  sources: FlowSource[];
  /** 錢先進到哪個帳戶。 */
  hub: string;
  groups: FlowGroup[];
  /** 進來的錢；比例都以它為準。 */
  total: number;
  /** 畫面上水的總量，花的比收入多時會大於 total。 */
  drawn: number;
  received: number;
  /** 分配比進來的錢多出多少。 */
  shortfall: number;
}

/** 還沒歸類的花費沒有對應的項目，用這個 ID 區分。 */
export const UNSORTED_ITEM = "unsorted";
/** 直接付的家用屬於哪一項：這個開頭後面接項目的 ID。 */
export const DIRECT_ITEM = "direct:";

const sum = (rows: { amount: number }[]) =>
  rows.reduce((total, row) => total + row.amount, 0);
const sumDone = (rows: { done: number }[]) =>
  rows.reduce((total, row) => total + row.done, 0);

export const ADVANCE_LABEL = "先幫家庭付的";
export const flowGroupNames = (personal: boolean) => ({
  fixed: "固定開銷",
  personal: personal ? "個人消費" : "日常花費",
  saving: "投資理財",
});

/**
 * 個人分頁裡不用轉出去的固定支出（訂閱、電信）算自己花的；
 * 存下來準備付稅金、保險的算固定開銷，沒有指定用途的才是投資理財。
 */
export function groupOf(
  { pot }: BudgetPotMonth,
  personal: boolean,
): Exclude<SpendGroupId, "advance"> {
  if (pot.bucket === "saving")
    return pot.categoryIds.length ? "fixed" : "saving";
  if (pot.bucket === "daily") return "personal";
  if (pot.bucket === "fixed" && personal && !pot.toAccountId && !pot.toLabel)
    return "personal";
  return "fixed";
}

/**
 * 把一個月的分配整理成「收入 → 三大類 → 各個用途」。
 * 還沒進來的收入用預計金額，因此發薪前就能看到完整的流向。
 */
export function buildBudgetFlow(
  data: BudgetOwnerMonth,
  accounts: BudgetAccount[],
  tabNames: Readonly<Record<string, string>> = {},
): BudgetFlow {
  const accountName = new Map(accounts.map((row) => [row.id, row.name]));
  const personal = data.kind !== "shared";
  const income = data.pots.filter((row) => row.pot.bucket === "income");
  const sources: FlowSource[] = [
    ...income.map((row) => ({
      id: row.pot.id,
      name: row.pot.name,
      amount: Math.max(row.allocated ?? 0, row.used),
      done: row.used,
    })),
    ...data.contributions.map((row) => ({
      id: `from:${row.owner}`,
      name: contributionLabel(row.owner, tabNames[row.owner]),
      amount: Math.max(row.planned, row.transferred),
      done: row.transferred,
    })),
    {
      id: "other",
      name: "其他收入",
      amount: data.income.other,
      done: data.income.other,
    },
    {
      id: "before",
      name: "之前還沒分配的",
      amount: Math.max(0, data.unassignedBefore),
      done: Math.max(0, data.unassignedBefore),
    },
  ].filter((row) => Math.round(row.amount) > 0);

  const hubNames = new Set(
    income.flatMap((row) => accountName.get(row.pot.accountId ?? "") ?? []),
  );
  const hub =
    [...hubNames].join("、") ||
    accounts.find(
      (row) => row.owner === data.owner && row.accountType !== "credit",
    )?.name ||
    "這個分頁的帳戶";

  const names: Record<SpendGroupId | "rest", string> = {
    ...flowGroupNames(personal),
    advance: ADVANCE_LABEL,
    rest: data.planned
      ? "還沒分配"
      : data.visible
        ? "這個月多出來的"
        : "看不到去向的",
  };
  const items: Record<SpendGroupId, FlowItem[]> = {
    fixed: [],
    personal: [],
    saving: [],
    advance: [],
  };
  for (const row of data.pots) {
    const { pot } = row;
    if (pot.bucket === "income") continue;
    const to = pot.toAccountId
      ? (accountName.get(pot.toAccountId) ?? "其他帳戶")
      : (pot.toLabel ?? (pot.bucket === "family" ? "其他分頁" : null));
    const isFamily = pot.bucket === "family";
    const moved = isFamily
      ? row.entries
          .filter((entry) => entry.transfer)
          .reduce((total, entry) => total + entry.amount, 0)
      : row.transferred;
    const spent = isFamily ? moved : Math.max(row.used, moved);
    const doneAmount = !data.planned ? spent : to ? moved : row.used;
    // 只轉了錢但沒有分配時，仍要看得到這筆流向。
    const amount = data.planned
      ? Math.max((row.allocated ?? 0) + row.moved, to ? doneAmount : 0)
      : spent;
    if (amount <= 0) continue;
    items[groupOf(row, personal)].push({
      id: pot.id,
      name: pot.name,
      amount,
      done: Math.min(amount, Math.max(0, doneAmount)),
      actual: doneAmount,
      to,
      day: pot.dayOfMonth,
      direct: false,
    });
  }
  if (!data.planned && Math.round(data.unsortedSpend) > 0)
    items.personal.push({
      id: UNSORTED_ITEM,
      name: "還沒歸類",
      amount: data.unsortedSpend,
      done: data.unsortedSpend,
      actual: data.unsortedSpend,
      to: null,
      day: null,
      direct: false,
    });
  const groups: FlowGroup[] = (
    ["fixed", "personal", "saving", "advance"] as const
  )
    .filter((id) => items[id].length > 0)
    .map((id) => ({
      id,
      name: names[id],
      amount: sum(items[id]),
      done: sumDone(items[id]),
      items: items[id].sort((a, b) => b.amount - a.amount),
    }));
  const incoming = sum(sources);
  const rest = Math.round(incoming - sum(groups));
  if (rest > 0 && groups.length > 0)
    groups.push({
      id: "rest",
      name: names.rest,
      amount: rest,
      done: 0,
      items: [],
    });
  return {
    planned: data.planned,
    sources,
    hub,
    groups,
    total: incoming > 0 ? incoming : sum(groups),
    drawn: Math.max(incoming, sum(groups)),
    received: Math.min(incoming, sumDone(sources)),
    shortfall: Math.max(0, -rest),
  };
}

/** 帳戶名稱改成平常的叫法，窄的欄位才放得下。 */
const shortAccount = (name: string) =>
  name
    .replace(/世華銀行 |銀行 /, " ")
    .replace(/^台北富邦/, "富邦")
    .replace(/^中華郵政/, "郵局");

/**
 * 發薪前看的分配地圖：每月的錢進來以後，分到哪幾個帳戶、各做什麼用。
 * 只看分配的金額，轉了沒、花了多少都不影響，改分配時才會變。
 * home 是大家把家用轉進去的帳戶，家庭分頁用它當起點。
 */
export function buildPlanFlow(
  data: BudgetOwnerMonth,
  accounts: BudgetAccount[],
  home?: string,
  tabNames: Readonly<Record<string, string>> = {},
): BudgetFlow {
  const accountName = new Map(accounts.map((row) => [row.id, row.name]));
  const income = data.pots.filter((row) => row.pot.bucket === "income");
  const sources: FlowSource[] = [
    ...data.contributions.map((row) => ({
      id: `from:${row.owner}`,
      name: contributionLabel(row.owner, tabNames[row.owner]),
      amount: row.planned,
    })),
    ...income.map((row) => ({
      id: row.pot.id,
      name: row.pot.name,
      amount: row.allocated ?? 0,
    })),
  ]
    .filter((row) => Math.round(row.amount) > 0)
    .map((row) => ({ ...row, done: row.amount }));
  const hub = shortAccount(
    (data.kind === "shared" ? home : undefined) ??
      income.flatMap(
        (row) => accountName.get(row.pot.accountId ?? "") ?? [],
      )[0] ??
      "這個分頁的帳戶",
  );
  const bank = hub.replace(/ \d+$/, "");

  const places = new Map<string, FlowItem[]>();
  for (const row of data.pots) {
    const { pot } = row;
    const amount = row.allocated ?? 0;
    if (pot.bucket === "income" || Math.round(amount) <= 0) continue;
    const to = pot.toAccountId
      ? shortAccount(accountName.get(pot.toAccountId) ?? "其他帳戶")
      : (pot.toLabel ?? (pot.bucket === "family" ? "其他分頁" : null));
    // 「爸爸（姐姐的中信）」用爸爸當名稱，括號裡的寫在用途下面。
    const [, name, note] = /^(.*?)(?:（(.*)）)?$/.exec(to ?? "")!;
    // 共用分頁的錢幾乎都留在同一個帳戶，再分成固定要付的和日常花的才看得懂。
    const place = to
      ? name!
      : data.kind !== "shared"
        ? `留在${bank}`
        : groupOf(row, false) === "personal"
          ? `${bank}・日常`
          : `${bank}・固定`;
    places.set(place, [
      ...(places.get(place) ?? []),
      {
        id: pot.id,
        name: pot.name,
        amount,
        done: amount,
        actual: amount,
        to: to ? (note ?? "") : null,
        day: pot.dayOfMonth,
        direct: false,
      },
    ]);
  }
  const groups: FlowGroup[] = [...places]
    .map(([name, items]) => ({
      id: name,
      name,
      amount: sum(items),
      done: sum(items),
      items: items.sort((a, b) => b.amount - a.amount),
    }))
    .sort((a, b) => b.amount - a.amount);
  const incoming = sum(sources);
  const allocated = sum(groups);
  const rest = Math.round(incoming - allocated);
  if (rest > 0 && groups.length > 0)
    groups.push({
      id: REST_GROUP,
      name: "還沒分配",
      amount: rest,
      done: 0,
      items: [],
    });
  return {
    planned: true,
    sources,
    hub,
    groups,
    total: incoming > 0 ? incoming : allocated,
    drawn: Math.max(incoming, allocated),
    received: incoming,
    // 沒有登記收入時不知道夠不夠，不能說不夠。
    shortfall: incoming > 0 ? Math.max(0, -rest) : 0,
  };
}

export function contributionLabel(owner: BudgetOwner, name?: string) {
  return owner === "me" ? "我放進來" : `${name ?? "其他分頁"}放進來`;
}

export interface FlowBand {
  id: string;
  group: FlowGroupId;
  /** 帶狀區域的 SVG path。 */
  path: string;
  /** 已完成的部分；還沒開始時為 null。 */
  donePath: string | null;
  /** 順著水流的細紋。 */
  currents: string[];
  /** 從收入分出來的這一段由水色漸變成類別色。 */
  fromSource: boolean;
  itemId?: string;
}

const ITEM_ROW = 48;
const GROUP_GAP = 24;
const MIN_BLOCK = 56;
const STREAM_HEIGHT = 320;

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

function band(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
) {
  const middle = (x0 + x1) / 2;
  return `M${x0} ${y0}C${middle} ${y0} ${middle} ${y1} ${x1} ${y1}V${y1 + thickness}C${middle} ${y1 + thickness} ${middle} ${y0 + thickness} ${x0} ${y0 + thickness}Z`;
}

type Point = [x: number, y: number];

/** 沿著路線左右輕輕擺動的線；太細的水流擺不開，就走直線。 */
function ripple(route: Point[], sway: number, phase: number) {
  let travelled = 0;
  const points = route.map(([x, y], index): Point => {
    const [px, py] = route[Math.max(0, index - 1)]!;
    const [nx, ny] = route[Math.min(route.length - 1, index + 1)]!;
    travelled += Math.hypot(x - px, y - py);
    const length = Math.hypot(nx - px, ny - py) || 1;
    const shift = sway * Math.sin(travelled / 14 + phase);
    return [x - ((ny - py) / length) * shift, y + ((nx - px) / length) * shift];
  });
  const at = ([x, y]: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  return `M${at(points[0]!)}${points
    .slice(1, -1)
    .map((point, index) => {
      const next = points[index + 2]!;
      return `Q${at(point)} ${at([(point[0] + next[0]) / 2, (point[1] + next[1]) / 2])}`;
    })
    .join("")}L${at(points.at(-1)!)}`;
}

/** 越寬的水流細紋越多，平均分布在水流裡。 */
function currentsOf(thickness: number, routeAt: (offset: number) => Point[]) {
  const count = clamp(Math.round(thickness / 18), 1, 6);
  const sway = clamp(thickness * 0.1, 0, 2.2);
  return Array.from({ length: count }, (_, index) =>
    ripple(routeAt((thickness * (index + 0.5)) / count), sway, index * 2.1),
  );
}

function bandCurrents(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
) {
  const middle = (x0 + x1) / 2;
  const steps = Math.max(8, Math.round((x1 - x0) / 9));
  return currentsOf(thickness, (offset) =>
    Array.from({ length: steps + 1 }, (_, index): Point => {
      const t = index / steps;
      const u = 1 - t;
      const ends = [u ** 3, 3 * u * t * (u + t), t ** 3] as const;
      return [
        ends[0] * x0 + ends[1] * middle + ends[2] * x1,
        // 控制點與兩端同高，所以只看前後各佔多少。
        (u ** 3 + 3 * u * u * t) * y0 + (t ** 3 + 3 * u * t * t) * y1 + offset,
      ];
    }),
  );
}

/** 占收入多少；先幫家庭付的不是自己的開銷，不寫比例。 */
export const flowShare = (group: FlowGroup, total: number) =>
  group.id === "advance"
    ? ""
    : `${Math.round((group.amount / Math.max(1, total)) * 100)}%`;

/** 依金額比例排出三欄；每個用途至少保留兩行文字的高度。 */
export function layoutBudgetFlow(flow: BudgetFlow, width: number) {
  const tankWidth = Math.round(clamp(width * 0.17, 144, 184));
  const blockWidth = Math.round(clamp(width * 0.15, 116, 160));
  const itemWidth = Math.round(clamp(width * 0.3, 224, 320));
  const itemX = width - itemWidth;
  const blockX = Math.round(tankWidth + (itemX - tankWidth - blockWidth) / 2);
  const scale = STREAM_HEIGHT / Math.max(1, flow.drawn);
  const size = (amount: number) => Math.max(2, amount * scale);
  const bands: FlowBand[] = [];
  const progress = (row: { amount: number; done: number }) =>
    clamp(row.done / row.amount, 0, 1);

  let y = 0;
  const blocks = flow.groups.map((group) => {
    const thickness = size(group.amount);
    const height = Math.max(MIN_BLOCK, thickness);
    const rows = group.items.map((item) => ({
      item,
      // 相鄰的色塊之間留縫，才分得出是兩項。
      height: Math.max(ITEM_ROW, size(item.amount) + 8),
    }));
    const rowsHeight = rows.reduce((total, row) => total + row.height, 0);
    const span = Math.max(height, rowsHeight);
    let rowY = y + (span - rowsHeight) / 2;
    const items = rows.map((row) => {
      const box = {
        item: row.item,
        y: rowY,
        height: row.height,
        thickness: size(row.item.amount),
      };
      rowY += row.height;
      return box;
    });
    const block = {
      group,
      y: y + (span - height) / 2,
      height,
      thickness,
      items,
    };
    y += span + GROUP_GAP;
    return block;
  });
  const streams = blocks.reduce((total, block) => total + block.thickness, 0);
  const height = Math.max(y - GROUP_GAP, streams + 16);
  const tankY = (height - streams) / 2;

  let out = tankY;
  for (const block of blocks) {
    const { group, thickness } = block;
    const blockTop = block.y + (block.height - thickness) / 2;
    const ratio = progress(group);
    const from: [number, number, number, number] = [
      tankWidth,
      out,
      blockX,
      blockTop,
    ];
    bands.push({
      id: `group-${group.id}`,
      group: group.id,
      fromSource: true,
      path: band(...from, thickness),
      donePath: ratio > 0 ? band(...from, thickness * ratio) : null,
      currents: bandCurrents(...from, thickness),
    });
    out += thickness;
    let inside = blockTop;
    for (const row of block.items) {
      const itemRatio = progress(row.item);
      const to: [number, number, number, number] = [
        blockX + blockWidth,
        inside,
        itemX,
        row.y + (row.height - row.thickness) / 2,
      ];
      bands.push({
        id: `item-${row.item.id}`,
        group: group.id,
        itemId: row.item.id,
        fromSource: false,
        path: band(...to, row.thickness),
        donePath: itemRatio > 0 ? band(...to, row.thickness * itemRatio) : null,
        currents: bandCurrents(...to, row.thickness),
      });
      inside += row.thickness;
    }
  }
  return {
    height,
    bands,
    blocks,
    tank: { y: tankY, height: streams, width: tankWidth },
    blockX,
    blockWidth,
    itemX,
    itemWidth,
  };
}

export interface FlowStripe {
  /** 從水柱往下、再轉向右邊那一列的 SVG path。 */
  path: string;
  donePath: string | null;
  /** 順著水流的細紋。 */
  currents: string[];
}

export type FlowRow =
  | { kind: "income"; y: number; height: number }
  | { kind: "group"; y: number; height: number; group: FlowGroup }
  | {
      kind: "item";
      y: number;
      height: number;
      group: FlowGroup;
      /** 還沒分配的部分沒有項目。 */
      item: FlowItem | null;
      stripe: FlowStripe;
    };

const COLUMN = 88;
const BEND = 8;
const ROW = { income: 64, source: 20, group: 44, item: 56 };

/** 一道水往下流到 y，再轉彎流到右邊的 end；整段粗細不變。 */
function bend(
  x: number,
  thickness: number,
  top: number,
  y: number,
  end: number,
) {
  const outer = BEND + thickness;
  return `M${x} ${top}V${y + thickness - outer}a${outer} ${outer} 0 0 0 ${outer} ${outer}H${end}V${y}H${x + outer}a${BEND} ${BEND} 0 0 1 ${-BEND} ${-BEND}V${top}Z`;
}

/** 與 bend 同一條路線的細紋。 */
function bendCurrents(
  x: number,
  thickness: number,
  top: number,
  y: number,
  end: number,
) {
  return currentsOf(thickness, (offset) => {
    const radius = BEND + thickness - offset;
    const left = x + offset;
    const turn = y - BEND;
    const points: Point[] = [];
    for (let at = top; at < turn; at += 9) points.push([left, at]);
    for (let step = 0; step <= 6; step++) {
      const angle = (step / 6) * (Math.PI / 2);
      points.push([
        left + radius * (1 - Math.cos(angle)),
        turn + radius * Math.sin(angle),
      ]);
    }
    if (left + radius < end) points.push([end, turn + radius]);
    return points;
  });
}

/**
 * 手機版：收入是一根水柱，由上往下流，最靠右的一道先轉出去，水柱越來越窄。
 * 每一道的出口正對著自己那一列文字，不用再對照顏色。
 */
export function layoutFlowColumn(flow: BudgetFlow, extraLines = 0) {
  const scale = COLUMN / Math.max(1, flow.drawn);
  const lanes = flow.groups.flatMap((group, groupIndex) => {
    const items: (FlowItem | null)[] = group.items.length
      ? group.items
      : [null];
    return items.map((item, index) => ({
      group,
      item,
      thickness: Math.max(2, (item ?? group).amount * scale),
      ratio: clamp(
        (item ?? group).done / Math.max(1, (item ?? group).amount),
        0,
        1,
      ),
      first: index === 0,
      /** 與右邊那一道之間的縫；不同類別留寬一點。 */
      gap: index > 0 ? 1 : groupIndex > 0 ? 3 : 0,
    }));
  });
  const width = lanes.reduce(
    (total, lane) => total + lane.thickness + lane.gap,
    0,
  );
  const end = width + BEND + 6;
  const incomeHeight =
    ROW.income +
    extraLines * ROW.source +
    (flow.sources.length > 1 ? flow.sources.length * ROW.source : 0);
  const rows: FlowRow[] = [{ kind: "income", y: 0, height: incomeHeight }];
  let y = incomeHeight;
  let x = width;
  for (const lane of lanes) {
    if (lane.first && lane.item) {
      rows.push({ kind: "group", y, height: ROW.group, group: lane.group });
      y += ROW.group;
    }
    x -= lane.thickness + lane.gap;
    const height = Math.max(ROW.item, lane.thickness + 16);
    const exit = y + (height - lane.thickness) / 2;
    const done = lane.thickness * lane.ratio;
    rows.push({
      kind: "item",
      y,
      height,
      group: lane.group,
      item: lane.item,
      stripe: {
        path: bend(x, lane.thickness, 0, exit, end),
        donePath:
          done > 0 ? bend(x + lane.thickness - done, done, 0, exit, end) : null,
        currents: bendCurrents(x, lane.thickness, 0, exit, end),
      },
    });
    y += height;
  }
  return { width, end, height: y, rows };
}
