import {
  DEFAULT_BUDGET_OWNER,
  DEFAULT_BUDGET_OWNERS,
  type BudgetAccess,
  type BudgetAccount,
  type BudgetEntry,
  type BudgetMove,
  type BudgetOwner,
  type BudgetOwnerMonth,
  type BudgetOwnerTab,
  type BudgetPot,
  type BudgetPotMonth,
  type BudgetSettings,
} from "./api/budget";
import { activityAmountTwd } from "./activity/flow";
import { activityDateKey } from "./activity/list";
import type { ActivityItem } from "./activity/types";

export const DEFAULT_BUDGET_SETTINGS: BudgetSettings = {
  warnPercent: 20,
  push: true,
  overspend: "carry",
  partnerEmail: null,
  partnerOwnerId: null,
  access: { me: "edit" },
  partnerOtherPages: "none",
};

export function shiftBudgetMonth(month: string, offset: number) {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value - 1 + offset, 1))
    .toISOString()
    .slice(0, 7);
}

/** 證券交割與換匯是自己的錢換形式，不是花掉或賺到。 */
const ASSET_SWAP = /證交款|交割款|複委託(?!.*手續費)|結購|結售/;
/** 轉帳配對允許的入帳日差。 */
const PAIR_MAX_DAYS = 1;

const normalize = (value: string) => value.normalize("NFKC").toLowerCase();

function searchText(item: ActivityItem) {
  return normalize(
    [item.title, item.originalTitle, item.merchant, item.note]
      .filter(Boolean)
      .join(" "),
  );
}

/** 銀行明細常在前面加上通路說明，轉帳則以對方末碼最能辨認。 */
function suggestedKeyword(item: ActivityItem) {
  const title = item.originalTitle ?? item.title;
  const account = /\*{2,}\s*(\d{3,})/.exec(title);
  if (account) return account[1];
  return (item.merchant ?? title).normalize("NFKC").trim().slice(0, 40);
}

export interface BudgetInput {
  month: string;
  today: string;
  pots: BudgetPot[];
  allocations: { potId: string; month: string; amount: number }[];
  moves: BudgetMove[];
  /** 使用者逐筆指定的歸屬；potId 為 null 表示不算進預算。 */
  assignments: ReadonlyMap<string, string | null>;
  accounts: BudgetAccount[];
  items: ActivityItem[];
  rates: Readonly<Record<string, number>>;
  settings: BudgetSettings;
  access: Record<BudgetOwner, BudgetAccess>;
  /** 目前的分頁；省略時只有預設的「我的」。 */
  ownerTabs?: BudgetOwnerTab[];
}

type Sorted = {
  /** potId → 月份 → 金額與明細。 */
  used: Map<string, Map<string, number>>;
  transferred: Map<string, Map<string, number>>;
  entries: Map<string, BudgetEntry[]>;
  otherIncome: Map<string, number>;
  unsorted: Map<BudgetOwner, BudgetEntry[]>;
  unsortedIncome: Map<BudgetOwner, BudgetEntry[]>;
};

function addTo(
  map: Map<string, Map<string, number>>,
  id: string,
  month: string,
  amount: number,
) {
  const months = map.get(id) ?? new Map<string, number>();
  months.set(month, (months.get(month) ?? 0) + amount);
  map.set(id, months);
}

/** 自己帳戶間的轉帳：轉出的交易 ID 對應到轉入的帳戶。 */
function pairTransfers(items: ActivityItem[]) {
  const incoming = items.filter(
    (item) => item.source === "bank" && (item.amount ?? 0) > 0,
  );
  const taken = new Set<string>();
  const destinations = new Map<string, string>();
  for (const item of items) {
    if (item.source !== "bank" || (item.amount ?? 0) >= 0) continue;
    if (!item.excludedFromCalculation) continue;
    const day = Date.parse(activityDateKey(item));
    const match = incoming.find(
      (other) =>
        !taken.has(other.id) &&
        other.accountId !== item.accountId &&
        other.currency === item.currency &&
        other.amount === -item.amount! &&
        Math.abs(Date.parse(activityDateKey(other)) - day) <=
          PAIR_MAX_DAYS * 86_400_000,
    );
    if (!match?.accountId) continue;
    taken.add(match.id);
    destinations.set(item.id, match.accountId);
  }
  return { destinations, received: taken };
}

function sortItems(
  input: BudgetInput,
  isShared: (owner: BudgetOwner | null | undefined) => boolean,
): Sorted {
  const { pots, accounts, items, month } = input;
  const ownerOf = new Map(accounts.map((row) => [row.id, row.owner]));
  const potById = new Map(pots.map((pot) => [pot.id, pot]));
  const { destinations, received } = pairTransfers(items);
  const result: Sorted = {
    used: new Map(),
    transferred: new Map(),
    entries: new Map(),
    otherIncome: new Map(),
    unsorted: new Map(),
    unsortedIncome: new Map(),
  };
  /** 同一條轉帳路線的交易，稍後再分給共用這條路線的項目。 */
  const routes = new Map<
    string,
    {
      month: string;
      targets: BudgetPot[];
      /** 超過分配的部分算在哪一項。 */
      overflow: BudgetPot;
      items: ActivityItem[];
    }
  >();
  const addToRoute = (
    key: string,
    item: ActivityItem,
    targets: BudgetPot[],
    overflow: BudgetPot,
  ) => {
    const routeMonth = activityDateKey(item).slice(0, 7);
    const id = `${key}|${routeMonth}`;
    const route = routes.get(id) ?? {
      month: routeMonth,
      targets,
      overflow,
      items: [],
    };
    route.items.push(item);
    routes.set(id, route);
  };

  const record = (
    pot: BudgetPot,
    item: ActivityItem,
    amount: number,
    transfer: boolean,
  ) => {
    const day = activityDateKey(item);
    const isMove =
      transfer && pot.bucket !== "daily" && pot.bucket !== "income";
    if (isMove) addTo(result.transferred, pot.id, day.slice(0, 7), amount);
    // 存錢項目轉到目的地仍是自己的錢，只有真的花掉才減少。
    if (!isMove || pot.bucket === "fixed" || pot.bucket === "family")
      addTo(result.used, pot.id, day.slice(0, 7), amount);
    if (day.startsWith(month))
      result.entries.set(pot.id, [
        ...(result.entries.get(pot.id) ?? []),
        toEntry(item, amount, transfer),
      ]);
  };

  for (const item of items) {
    if (item.amount == null || item.source === "investment" || item.trade)
      continue;
    const signed = activityAmountTwd(item, input.rates);
    if (
      !signed ||
      ASSET_SWAP.test((item.originalTitle ?? item.title).normalize("NFKC"))
    )
      continue;
    const accountOwner: BudgetOwner | null = item.accountId
      ? (ownerOf.get(item.accountId) ?? null)
      : "me";
    const transfer = item.categoryId === "transfer";
    const outflow = signed < 0 || item.refund === true;

    const assigned = input.assignments.get(item.id);
    if (assigned !== undefined) {
      const pot = assigned === null ? undefined : potById.get(assigned);
      if (pot)
        record(
          pot,
          item,
          pot.bucket === "income" || pot.bucket === "family"
            ? Math.abs(signed)
            : -signed,
          transfer,
        );
      if (pot || assigned === null) continue;
    }

    // 項目可以指定別的帳戶代付，因此同一人名下或指定該帳戶的項目都能比對。
    const reachable = pots.filter(
      (pot) =>
        (accountOwner !== null && pot.owner === accountOwner) ||
        (pot.accountId !== null && pot.accountId === item.accountId) ||
        (!outflow &&
          pot.bucket === "family" &&
          isShared(accountOwner) &&
          pot.keywords.length > 0),
    );
    const text = searchText(item);
    const byKeyword = (candidates: BudgetPot[]) => {
      let best: { pot: BudgetPot; length: number } | undefined;
      for (const pot of candidates) {
        // 轉帳只認從指定帳戶轉出的，經過其他帳戶再轉一手的不重複計算。
        if (
          transfer &&
          outflow &&
          (pot.accountId ?? item.accountId) !== item.accountId
        )
          continue;
        for (const keyword of pot.keywords) {
          const needle = normalize(keyword.trim());
          if (
            needle &&
            text.includes(needle) &&
            needle.length > (best?.length ?? 0)
          )
            best = { pot, length: needle.length };
        }
      }
      return best?.pot;
    };

    if (outflow) {
      const spendable = reachable.filter((pot) => pot.bucket !== "income");
      // 備註比目的地更能說明用途，例如借道其他帳戶去買股票。
      const noted =
        item.excludedFromCalculation && !transfer
          ? undefined
          : byKeyword(spendable);
      const destination = destinations.get(item.id);
      if (
        !noted &&
        destination &&
        reachable.some((pot) => pot.toAccountId === destination)
      ) {
        const targets = pots.filter(
          (pot) =>
            pot.toAccountId === destination &&
            (pot.accountId
              ? pot.accountId === item.accountId
              : pot.owner === accountOwner),
        );
        if (targets.length > 0)
          addToRoute(
            `${item.accountId}|${destination}`,
            item,
            targets,
            targets.at(-1)!,
          );
        continue;
      }
      // 轉給同一個對象的錢有好幾種用途時（例如家庭開銷和租房），依分配金額分開。
      if (noted?.toLabel && transfer) {
        const targets = spendable.filter(
          (pot) =>
            pot.owner === noted.owner &&
            pot.toLabel === noted.toLabel &&
            pot.keywords.some((word) => text.includes(normalize(word.trim()))),
        );
        if (targets.length > 1) {
          addToRoute(
            `${item.accountId}|label:${noted.toLabel}`,
            item,
            targets,
            noted,
          );
          continue;
        }
      }
      // 使用者排除或已辨認為互轉、繳卡費的交易不算花費；轉帳仍可用關鍵字指定。
      if (item.excludedFromCalculation && !transfer) continue;
      const pot =
        noted ??
        (item.excludedFromCalculation || transfer
          ? undefined
          : spendable.find((candidate) =>
              candidate.categoryIds.includes(item.categoryId ?? "other"),
            ));
      if (pot) {
        record(pot, item, -signed, transfer);
        continue;
      }
      if (item.excludedFromCalculation || !accountOwner) continue;
      if (activityDateKey(item).startsWith(month))
        result.unsorted.set(accountOwner, [
          ...(result.unsorted.get(accountOwner) ?? []),
          toEntry(item, -signed, transfer),
        ]);
      continue;
    }

    const pot = byKeyword(
      reachable.filter(
        (candidate) =>
          candidate.bucket === "income" ||
          // 轉給家庭的關鍵字只認進到家庭帳戶的錢，對方轉回來的不算。
          (candidate.bucket === "family" &&
            isShared(accountOwner) &&
            !item.excludedFromCalculation &&
            !received.has(item.id)),
      ),
    );
    if (pot) {
      record(pot, item, signed, transfer);
      continue;
    }
    if (item.excludedFromCalculation || received.has(item.id)) continue;
    const incomePot = transfer
      ? undefined
      : reachable.find(
          (candidate) =>
            candidate.bucket === "income" &&
            candidate.categoryIds.includes(item.categoryId ?? "other"),
        );
    if (incomePot) {
      record(incomePot, item, signed, transfer);
      continue;
    }
    if (!accountOwner) continue;
    const day = activityDateKey(item);
    if (transfer) {
      if (day.startsWith(month))
        result.unsortedIncome.set(accountOwner, [
          ...(result.unsortedIncome.get(accountOwner) ?? []),
          toEntry(item, signed, true),
        ]);
    } else {
      const key = `${accountOwner}|${day.slice(0, 7)}`;
      result.otherIncome.set(key, (result.otherIncome.get(key) ?? 0) + signed);
    }
  }

  // 同一條路線有多個項目時，先找分配金額剛好相同的，其餘由上到下填滿。
  for (const {
    month: routeMonth,
    targets,
    overflow,
    items: moved,
  } of routes.values()) {
    const room = new Map(
      targets.map((pot) => [
        pot.id,
        input.allocations.find(
          (row) => row.potId === pot.id && row.month === routeMonth,
        )?.amount ?? 0,
      ]),
    );
    const rest: { item: ActivityItem; amount: number }[] = [];
    for (const item of moved) {
      const amount = Math.abs(activityAmountTwd(item, input.rates) ?? 0);
      const exact = targets.find((pot) => room.get(pot.id) === amount);
      if (!exact) {
        rest.push({ item, amount });
        continue;
      }
      record(exact, item, amount, true);
      room.set(exact.id, 0);
    }
    for (const { item, amount } of rest) {
      let left = amount;
      const shares = new Map<BudgetPot, number>();
      for (const pot of targets) {
        const part = Math.min(left, room.get(pot.id) ?? 0);
        if (part <= 0) continue;
        shares.set(pot, part);
        room.set(pot.id, (room.get(pot.id) ?? 0) - part);
        left -= part;
      }
      // 存錢項目只認到分配的金額；多轉過去的可能是要繳卡費，不算存起來。
      if (left > 0 && overflow.bucket !== "saving")
        shares.set(overflow, (shares.get(overflow) ?? 0) + left);
      for (const [pot, share] of shares) record(pot, item, share, true);
    }
  }
  return result;
}

function toEntry(
  item: ActivityItem,
  amount: number,
  transfer: boolean,
): BudgetEntry {
  return {
    id: item.id,
    date: activityDateKey(item),
    title: item.title,
    accountId: item.accountId ?? null,
    cardLast4:
      item.source === "card"
        ? (/ · (\d{4})$/.exec(item.accountName ?? "")?.[1] ?? null)
        : null,
    accountName: [item.institutionName, item.accountLast4]
      .filter(Boolean)
      .join(" "),
    amount,
    transfer,
    category: item.category,
    keyword: suggestedKeyword(item),
  };
}

/** 某個分頁轉錢給共用分頁時使用的項目。 */
function familyPotOf(
  pots: BudgetPot[],
  owner: BudgetOwner,
  isShared: (owner: BudgetOwner) => boolean,
) {
  return isShared(owner)
    ? undefined
    : pots.find((pot) => pot.owner === owner && pot.bucket === "family");
}

/** 算出每個分頁在指定月份的水位。金額一律為台幣。 */
export function calculateBudget(
  input: BudgetInput,
): Record<BudgetOwner, BudgetOwnerMonth> {
  const { pots, month, settings } = input;
  const ownerTabs = input.ownerTabs?.length
    ? input.ownerTabs
    : DEFAULT_BUDGET_OWNERS;
  const sharedIds = new Set(
    ownerTabs.filter((tab) => tab.kind === "shared").map((tab) => tab.id),
  );
  const isShared = (owner: BudgetOwner | null | undefined) =>
    !!owner && sharedIds.has(owner);
  const ownerIds = [
    ...ownerTabs.map((tab) => tab.id),
    ...pots.map((pot) => pot.owner),
    ...input.accounts.flatMap((row) => (row.owner ? [row.owner] : [])),
  ].filter((id, index, all) => all.indexOf(id) === index);
  const currentMonth = input.today.slice(0, 7);
  const sorted = sortItems(input, isShared);
  const potById = new Map(pots.map((pot) => [pot.id, pot]));
  const allocations = new Map<string, Map<string, number>>();
  for (const row of input.allocations)
    if (potById.has(row.potId))
      addTo(allocations, row.potId, row.month, row.amount);
  const moves = new Map<string, Map<string, number>>();
  // 與家庭之間的調撥要從帳戶實際轉帳，因此一併增減對方轉給家庭的項目。
  const bridged = new Map<string, Map<string, number>>();
  const bridgedFromPots = new Map<string, Map<string, number>>();
  const takenFromUnassigned = new Map<string, Map<string, number>>();
  for (const move of input.moves) {
    const target = potById.get(move.toPotId);
    const source = move.fromPotId ? potById.get(move.fromPotId) : undefined;
    const from = source?.owner ?? move.fromOwner;
    if (!target || !from) continue;
    addTo(moves, target.id, move.month, move.amount);
    if (source) addTo(moves, source.id, move.month, -move.amount);
    else addTo(takenFromUnassigned, from, move.month, move.amount);
    if (isShared(target.owner) === isShared(from)) continue;
    const giving = isShared(target.owner);
    const person = giving ? from : target.owner;
    const bridge = familyPotOf(pots, person, isShared);
    if (!bridge) continue;
    const change = giving ? move.amount : -move.amount;
    addTo(bridged, bridge.id, move.month, change);
    addTo(moves, bridge.id, move.month, change);
    // 未分配的錢改由轉給家庭的項目扣除，不重複計算。
    if (giving && !source)
      addTo(takenFromUnassigned, from, move.month, -move.amount);
    else addTo(bridgedFromPots, person, move.month, change);
  }
  const at = (map: Map<string, Map<string, number>>, id: string, key: string) =>
    map.get(id)?.get(key) ?? 0;
  const firstMonth = (ids: string[]) =>
    ids
      .flatMap((id) => [...(allocations.get(id)?.keys() ?? [])])
      .sort()
      .at(0);

  // 沒有接上帳戶的人看不到實際入帳與轉帳，過去的月份也以預計金額計算。
  const connected = (owner: BudgetOwner) =>
    input.accounts.some(
      (row) => row.owner === owner && row.accountType !== "credit",
    );

  const potMonth = (pot: BudgetPot): BudgetPotMonth => {
    const allocated = allocations.get(pot.id);
    const usedIn = (key: string) => sorted.used.get(pot.id)?.get(key) ?? 0;
    const start = firstMonth([pot.id]);
    const tracksCarry =
      pot.bucket !== "income" &&
      pot.bucket !== "family" &&
      // 看不到花了多少，就不能說上個月有留下。
      (connected(pot.owner) || !!pot.accountId || !!pot.toAccountId);
    let carried = 0;
    let streak = 0;
    let previous: BudgetPotMonth["previous"] = {
      allocated: null,
      ready: 0,
      used: usedIn(shiftBudgetMonth(month, -1)),
    };
    let ready = 0;
    let remaining = 0;
    for (
      let key = start && start < month ? start : month;
      key <= month;
      key = shiftBudgetMonth(key, 1)
    ) {
      ready =
        (allocated?.get(key) ?? 0) +
        carried +
        (moves.get(pot.id)?.get(key) ?? 0);
      remaining = ready - usedIn(key);
      streak = remaining < 0 ? streak + 1 : 0;
      if (key === month) break;
      if (key === shiftBudgetMonth(month, -1))
        previous = {
          allocated: allocated?.get(key) ?? null,
          ready,
          used: usedIn(key),
        };
      carried = !tracksCarry
        ? 0
        : remaining > 0 || settings.overspend === "carry"
          ? remaining
          : 0;
    }
    // 先排之後的月份時，還沒過完的這個月不算進平均。
    const averageBase = month > currentMonth ? currentMonth : month;
    const history = [1, 2, 3].map((offset) => {
      const key = shiftBudgetMonth(averageBase, -offset);
      return usedIn(key);
    });
    // 剛開始記錄時不足 3 個月，只除以有紀錄以來的月數。
    const historyMonths = history.reduce(
      (months, value, index) => (value !== 0 ? index + 1 : months),
      0,
    );
    return {
      pot,
      allocated: allocated?.get(month) ?? null,
      carried,
      moved: moves.get(pot.id)?.get(month) ?? 0,
      ready,
      used: usedIn(month),
      transferred: sorted.transferred.get(pot.id)?.get(month) ?? 0,
      remaining,
      overspentStreak: tracksCarry ? streak : 0,
      // 只有一個月的紀錄不叫平均，寫出來會讓人照著改。
      average:
        historyMonths > 1
          ? Math.round(
              history.reduce((sum, value) => sum + value, 0) / historyMonths,
            )
          : null,
      previous,
      entries: (sorted.entries.get(pot.id) ?? []).sort((a, b) =>
        b.date.localeCompare(a.date),
      ),
    };
  };

  /**
   * 先幫家庭付的錢等家庭還，不算放進家庭。
   * 過去的月份轉得比約定少時，少的部分視為用先付的抵掉。
   */
  const bridges = new Map(
    pots
      .filter((pot) => pot.bucket === "family")
      .map((pot) => {
        const given = new Map<string, number>();
        let owed = 0;
        const start = firstMonth(
          pots.filter((row) => row.owner === pot.owner).map((row) => row.id),
        );
        for (
          let key = start ?? "";
          key && key <= month;
          key = shiftBudgetMonth(key, 1)
        ) {
          const cash = at(sorted.used, pot.id, key);
          given.set(key, cash);
        }
        return [pot.id, { given, owed }] as const;
      }),
  );

  const incomeSources = (owner: BudgetOwner) =>
    isShared(owner)
      ? pots.filter(
          (pot) =>
            pot.bucket === "family" ||
            (pot.owner === owner && pot.bucket === "income"),
        )
      : pots.filter((pot) => pot.owner === owner && pot.bucket === "income");

  const ownerMonth = (owner: BudgetOwner): BudgetOwnerMonth => {
    const own = pots.filter((pot) => pot.owner === owner);
    const rows = own.map(potMonth);
    const targets = own.filter((pot) => pot.bucket !== "income");
    const sources = incomeSources(owner);
    const receivedIn = (pot: BudgetPot, key: string) =>
      bridges.get(pot.id)?.given.get(key) ?? at(sorted.used, pot.id, key);
    const plannedIn = (list: BudgetPot[], key: string) =>
      list.reduce(
        (sum, pot) =>
          sum + at(allocations, pot.id, key) + at(bridged, pot.id, key),
        0,
      );
    const otherIn = (key: string) =>
      sorted.otherIncome.get(`${owner}|${key}`) ?? 0;
    // 已過去的月份以實際為準；還沒入帳或轉出的月份先用預計金額。
    const settledIn = (list: BudgetPot[], key: string) =>
      list.reduce((sum, pot) => {
        const actual = receivedIn(pot, key);
        return (
          sum +
          (key < currentMonth && connected(pot.owner)
            ? actual
            : Math.max(actual, plannedIn([pot], key)))
        );
      }, 0);
    const given = targets.filter((pot) => pot.bucket === "family");
    const kept = targets.filter((pot) => pot.bucket !== "family");
    const unassignedIn = (key: string) =>
      settledIn(sources, key) +
      otherIn(key) -
      plannedIn(kept, key) -
      settledIn(given, key) +
      at(bridgedFromPots, owner, key) -
      at(takenFromUnassigned, owner, key) -
      // 家庭收到的調撥已經指定用途，不再是還沒分配的錢。
      (isShared(owner)
        ? [...bridged.values()].reduce(
            (sum, months) => sum + (months.get(key) ?? 0),
            0,
          )
        : 0);

    const start = firstMonth(own.map((pot) => pot.id));
    let unassignedBefore = 0;
    if (start)
      for (let key = start; key < month; key = shiftBudgetMonth(key, 1))
        unassignedBefore += unassignedIn(key);

    const daily = rows.filter((row) => row.pot.bucket === "daily");
    const unsorted = (sorted.unsorted.get(owner) ?? []).sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    const unsortedSpend = unsorted
      .filter((entry) => !entry.transfer)
      .reduce((sum, entry) => sum + entry.amount, 0);
    const total = (
      list: BudgetPotMonth[],
      key: "ready" | "used" | "remaining",
    ) => list.reduce((sum, row) => sum + row[key], 0);
    return {
      owner,
      kind: isShared(owner) ? "shared" : "personal",
      access: input.access[owner],
      visible:
        connected(owner) &&
        (month >= currentMonth ||
          input.items.some(
            (item) =>
              activityDateKey(item).startsWith(month) &&
              input.accounts.some(
                (row) =>
                  row.id === item.accountId &&
                  row.owner === owner &&
                  row.accountType !== "credit",
              ),
          )),
      planned: targets.some((pot) => allocations.get(pot.id)?.has(month)),
      pots: rows,
      income: {
        expected: plannedIn(sources, month),
        received: sources.reduce((sum, pot) => sum + receivedIn(pot, month), 0),
        other: otherIn(month),
      },
      contributions: !isShared(owner)
        ? []
        : ownerIds.flatMap((from) => {
            if (isShared(from)) return [];
            const given = pots.filter(
              (pot) => pot.owner === from && pot.bucket === "family",
            );
            if (from !== DEFAULT_BUDGET_OWNER && !given.length) return [];
            return {
              owner: from,
              connected: connected(from),
              planned: plannedIn(given, month),
              transferred: given.reduce(
                (sum, pot) => sum + receivedIn(pot, month),
                0,
              ),
              direct: 0,
              advanced: 0,
            };
          }),
      advanced: 0,
      unassignedBefore,
      unassigned: unassignedBefore + unassignedIn(month),
      dailyReady: total(daily, "ready"),
      dailyUsed: total(daily, "used"),
      dailyLeft: total(daily, "remaining") - unsortedSpend,
      unsorted,
      unsortedSpend,
      unsortedIncome: sorted.unsortedIncome.get(owner) ?? [],
    };
  };
  return Object.fromEntries(
    ownerIds.map((owner) => [owner, ownerMonth(owner)]),
  ) as Record<BudgetOwner, BudgetOwnerMonth>;
}

/** 日常與固定支出的水位狀態；沒有可用金額也沒有花費時不警示。 */
export function budgetLevel(
  row: Pick<BudgetPotMonth, "pot" | "ready" | "remaining" | "used">,
  settings: Pick<BudgetSettings, "warnPercent">,
): "ok" | "low" | "empty" {
  if (row.pot.bucket !== "daily") return row.remaining < 0 ? "empty" : "ok";
  if (row.used <= 0) return "ok";
  if (row.remaining <= 0) return "empty";
  return row.remaining * 100 < row.ready * settings.warnPercent ? "low" : "ok";
}
