import { MANUAL_CONNECTOR_ID } from "@taiwan-fin-hub/shared";

/** 從目前餘額與庫存倒推過去每一天的純計算；資料讀取在 `repository.ts`。 */

export type HistoryPoint = { date: string; value: number };

export type DepositHistoryInput = {
  accounts: Array<{
    id: string;
    connectorId: string;
    currency: string;
    trackedOnly: boolean;
    bankCode?: string | null;
    /** 使用者匯入較早的明細時，資料完整到哪一天。 */
    coveredFrom?: string | null;
  }>;
  /** 每個帳戶每天最後一筆餘額，依日期升冪。 */
  snapshots: Array<{ accountId: string; date: string; balance: number }>;
  /** 每個帳戶第一筆餘額以前的入帳合計（每日一列）。 */
  flows: Array<{ accountId: string; date: string; amount: number }>;
  ratesToTwd: Readonly<Record<string, number>>;
};

/** 往前推指定月數；目標月份沒有該日時取月底。 */
export function monthsBefore(date: string, months: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  const day = value.getUTCDate();
  value.setUTCDate(1);
  value.setUTCMonth(value.getUTCMonth() - months);
  const lastDay = new Date(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0),
  ).getUTCDate();
  value.setUTCDate(Math.min(day, lastDay));
  return value.toISOString().slice(0, 10);
}

/** 階梯序列在某日的值；早於第一點時回傳 null。 */
function valueOn(points: HistoryPoint[], date: string) {
  let value: number | null = null;
  for (const point of points) {
    if (point.date > date) break;
    value = point.value;
  }
  return value;
}

/** 三個月內進出合計不到這個金額（台幣）的帳戶視為沒有變動，沿用餘額即可，不限制走勢起點。 */
const IDLE_ACCOUNT_TWD = 1_000;

/**
 * 合計走勢的起點。平常是最早的倒推起點；匯入較早的明細後，要等自己每個有進出的帳戶都補到，
 * 才往前延伸到都有資料的那一天，否則還沒補的帳戶會畫成一條假的平線。`synced` 是沒有匯入時的起點。
 */
function sharedStart(
  input: DepositHistoryInput,
  series: ReturnType<typeof buildAccountSeries>,
  windowMonths: number,
) {
  const held = series.filter((item) => item.holdBefore);
  const synced = held
    .map(({ account }) =>
      monthsBefore(
        input.snapshots.find((row) => row.accountId === account.id)!.date,
        windowMonths,
      ),
    )
    .sort()[0];
  if (!synced) return undefined;
  const covered = held
    .filter(({ account }) => {
      if (account.trackedOnly) return false;
      if (account.coveredFrom) return true;
      const rate =
        account.currency === "TWD"
          ? 1
          : (input.ratesToTwd[account.currency] ?? 0);
      const moved = input.flows
        .filter((row) => row.accountId === account.id)
        .reduce((sum, row) => sum + Math.abs(row.amount), 0);
      return moved * rate >= IDLE_ACCOUNT_TWD;
    })
    .map(({ points }) => points[0]!.date)
    .sort()
    .at(-1);
  return { start: covered && covered < synced ? covered : synced, synced };
}

/** 每個帳戶的餘額走勢（原幣）；首次同步以前由交易倒推，手動記帳的現金從第一筆開始。 */
function buildAccountSeries(input: DepositHistoryInput, windowMonths: number) {
  return input.accounts.flatMap((account) => {
    const snapshots = input.snapshots
      .filter((row) => row.accountId === account.id)
      .map((row) => ({ date: row.date, value: row.balance }));
    const first = snapshots[0];
    if (!first) return [];
    if (account.connectorId === MANUAL_CONNECTOR_ID)
      return [{ account, points: snapshots, holdBefore: false }];
    const synced = monthsBefore(first.date, windowMonths);
    const start =
      account.coveredFrom && account.coveredFrom < synced
        ? account.coveredFrom
        : synced;
    const flows = input.flows
      .filter((row) => row.accountId === account.id && row.date >= start)
      .sort((a, b) => b.date.localeCompare(a.date));
    const points: HistoryPoint[] = [];
    let balance = first.value;
    for (const flow of flows) {
      // 首次同步當天的收盤值就是第一筆餘額。
      if (flow.date < first.date)
        points.push({ date: flow.date, value: balance });
      balance -= flow.amount;
    }
    if (points.at(-1)?.date !== start)
      points.push({ date: start, value: balance });
    return [
      {
        account,
        points: [...points.reverse(), ...snapshots],
        holdBefore: true,
      },
    ];
  });
}

/**
 * 逐帳戶的餘額走勢（台幣，以目前匯率換算），只輸出有變動的日期；含只追蹤的帳戶。
 * 同一家銀行的帳戶從同一天開始，較晚的帳戶沿用最早推得的餘額，加總時才不會憑空跳升。
 */
export function buildAccountHistory(
  input: DepositHistoryInput,
  windowMonths: number,
) {
  const series = buildAccountSeries(input, windowMonths);
  const bankOf = (account: DepositHistoryInput["accounts"][number]) =>
    account.bankCode ?? account.connectorId;
  const starts = new Map<string, string>();
  for (const { account, points, holdBefore } of series) {
    const current = starts.get(bankOf(account));
    if (holdBefore && (!current || points[0]!.date < current))
      starts.set(bankOf(account), points[0]!.date);
  }
  return series.flatMap(({ account, points, holdBefore }) => {
    const rate =
      account.currency === "TWD"
        ? 1
        : (input.ratesToTwd[account.currency] ?? 0);
    const start = starts.get(bankOf(account));
    const opening =
      holdBefore && start && points[0]!.date > start
        ? [{ date: start, value: points[0]!.value }]
        : [];
    // 日期相同時以後面的為準；同步當天的收盤值取代倒推值。
    const byDate = new Map(
      [...opening, ...points].map((point) => [
        point.date,
        Math.round(point.value * rate),
      ]),
    );
    let previous: number | undefined;
    return [...byDate].flatMap(([date, netWorth], index) => {
      const keep = netWorth !== previous || index === byDate.size - 1;
      previous = netWorth;
      return keep ? [{ accountId: account.id, date, netWorth }] : [];
    });
  });
}

/**
 * 存款合計走勢（台幣，以目前匯率換算）。首次同步以前的餘額由同步時抓到的交易倒推，範圍為
 * 首次同步往前 `windowMonths` 個月，匯入較早的明細時見 `sharedStart`；更早開始的日期沿用該帳戶最早推得的餘額，避免後來才連接的
 * 帳戶讓走勢憑空跳升。手動記帳的現金沒有更早的資料，從第一筆開始計入。
 * 起點以所有帳戶計算，`includeTrackedOnly` 不同時兩條走勢的日期範圍一致。
 */
export function buildDepositHistory(
  input: DepositHistoryInput,
  windowMonths: number,
  includeTrackedOnly: boolean,
): { start: string; synced: string; points: HistoryPoint[] } | null {
  const series = buildAccountSeries(input, windowMonths);
  const shared = sharedStart(input, series, windowMonths);
  if (!shared) return null;
  const { start } = shared;

  const included = series.filter(
    ({ account }) => includeTrackedOnly || !account.trackedOnly,
  );
  const dates = [
    ...new Set([
      start,
      ...included.flatMap(({ points }) => points.map((point) => point.date)),
    ]),
  ]
    .filter((date) => date >= start)
    .sort();
  return {
    ...shared,
    points: dates.map((date) => ({
      date,
      value: Math.round(
        included.reduce((sum, { account, points, holdBefore }) => {
          const balance =
            valueOn(points, date) ?? (holdBefore ? points[0]!.value : 0);
          const rate =
            account.currency === "TWD"
              ? 1
              : (input.ratesToTwd[account.currency] ?? 0);
          return sum + balance * rate;
        }, 0),
      ),
    })),
  };
}

export type BrokerHoldingInput = {
  /** 只追蹤的券商帳戶目前的持股。 */
  positions: Array<{ account: string; symbol: string; quantity: number }>;
  /** 同一帳戶的庫存異動，依入帳順序；`balanceAfter` 為集保存摺異動後的庫存。 */
  movements: Array<{
    account: string;
    symbol: string;
    date: string;
    code: string | null;
    quantity: number;
    balanceAfter: number | null;
  }>;
  prices: Array<{ symbol: string; date: string; close: number }>;
};

/** 收盤價最多沿用幾天；連續假期以外的更長空窗視為沒有價格。 */
const PRICE_CARRY_DAYS = 14;

function daysBetween(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/** 異動代號第二碼：1 為轉入（買進、配發），2 為轉出（賣出、權證到期）。 */
function signedQuantity(code: string | null, quantity: number) {
  if (code?.[1] === "1") return quantity;
  if (code?.[1] === "2") return -quantity;
  return 0;
}

/**
 * 回傳計算只追蹤帳戶某日總市值的函式；缺少任何一檔的收盤價時回傳 null，
 * 由呼叫端略過該日，不把別人的持股算進來。庫存以成交日計，與集保每日總市值的算法一致。
 */
export function createBrokerValuation(input: BrokerHoldingInput) {
  const holdings = new Map<
    string,
    { symbol: string; current: number; steps: HistoryPoint[]; before: number }
  >();
  for (const row of input.positions)
    holdings.set(`${row.account}|${row.symbol}`, {
      symbol: row.symbol,
      current: row.quantity,
      steps: [],
      before: row.quantity,
    });
  for (const row of input.movements) {
    if (row.balanceAfter === null) continue;
    const key = `${row.account}|${row.symbol}`;
    const holding = holdings.get(key) ?? {
      symbol: row.symbol,
      current: 0,
      steps: [],
      before: 0,
    };
    holdings.set(key, holding);
    if (holding.steps.length === 0)
      holding.before =
        row.balanceAfter - signedQuantity(row.code, row.quantity);
    holding.steps.push({ date: row.date, value: row.balanceAfter });
  }
  for (const holding of holdings.values())
    holding.steps.sort((a, b) => a.date.localeCompare(b.date));

  const prices = new Map<string, HistoryPoint[]>();
  for (const row of input.prices) {
    const list = prices.get(row.symbol) ?? [];
    list.push({ date: row.date, value: row.close });
    prices.set(row.symbol, list);
  }
  const closeOn = (symbol: string, date: string) => {
    // 逐日估值會查很多次，價格已依日期排序，用二分搜尋。
    const points = prices.get(symbol) ?? [];
    let low = 0;
    let high = points.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (points[middle]!.date <= date) low = middle + 1;
      else high = middle;
    }
    const latest = points[low - 1];
    return latest && daysBetween(latest.date, date) <= PRICE_CARRY_DAYS
      ? latest.value
      : null;
  };

  return (date: string): number | null => {
    let total = 0;
    for (const holding of holdings.values()) {
      const quantity = valueOn(holding.steps, date) ?? holding.before;
      if (quantity === 0) continue;
      const close = closeOn(holding.symbol, date);
      if (close === null) return null;
      total += quantity * close;
    }
    return total;
  };
}

/**
 * 集保只提供最近幾個月的總市值；更早的以「當天庫存 × 收盤價」往前算到 `start`。
 * 遇到缺價的日期就停止，`complete` 為 false，由呼叫端決定走勢從哪天開始。
 */
export function extendStockTotals(
  first: string,
  start: string,
  input: BrokerHoldingInput,
): { points: HistoryPoint[]; complete: boolean } {
  const valueOnDate = createBrokerValuation(input);
  const dates = [
    ...new Set([start, ...input.prices.map((row) => row.date)]),
  ].filter((date) => date >= start && date < first);
  const points: HistoryPoint[] = [];
  let next = first;
  for (const date of dates.sort().reverse()) {
    const value = valueOnDate(date);
    if (value === null || daysBetween(date, next) > PRICE_CARRY_DAYS)
      return { points: points.reverse(), complete: false };
    points.push({ date, value: Math.round(value) });
    next = date;
  }
  return { points: points.reverse(), complete: true };
}

/**
 * 把集保每天的總市值拆回各證券戶。目前市值最大的一戶取「總市值減掉其他戶」，各戶加起來才會等於
 * 總市值；其他戶剛好只有一戶缺收盤價、而最大的一戶算得出來時，改由那一戶取差額。
 * 缺價的不只一戶時略過該日。
 */
export function splitBrokerHistory(
  totals: HistoryPoint[],
  input: BrokerHoldingInput,
  largest: string,
) {
  const accounts = [
    ...new Set(
      [...input.positions, ...input.movements].map((row) => row.account),
    ),
  ];
  const valuations = accounts.map((account) => ({
    account,
    valueOn: createBrokerValuation({
      positions: input.positions.filter((row) => row.account === account),
      movements: input.movements.filter((row) => row.account === account),
      prices: input.prices,
    }),
  }));
  return totals.flatMap(({ date, value: total }) => {
    const values = new Map(
      valuations.map(({ account, valueOn }) => [account, valueOn(date)]),
    );
    const missing = accounts.filter(
      (account) => account !== largest && values.get(account) === null,
    );
    if (missing.length > 1) return [];
    const rest = missing[0] ?? largest;
    if (rest !== largest && values.get(largest) === null) return [];
    const others = accounts.reduce(
      (sum, account) =>
        account === rest ? sum : sum + Math.round(values.get(account) ?? 0),
      0,
    );
    values.set(rest, Math.max(0, total - others));
    return accounts.map((account) => ({
      broker: account,
      date,
      netWorth: Math.round(values.get(account) ?? 0),
    }));
  });
}
