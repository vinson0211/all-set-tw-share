<script module lang="ts">
  import type { BudgetOwner } from "@taiwan-fin-hub/shared";

  /** 切到別頁再回來時，留在同一個人的分頁。 */
  let lastOwner: BudgetOwner = "me";
</script>

<script lang="ts">
  import { createQuery } from "@tanstack/svelte-query";
  import {
    accountHistoryQuery,
    brokerHistoryQuery,
    exchangeRatesQuery,
    manualAssetsQuery,
    netWorthHistoryQuery,
  } from "@/data/assets/queries";
  import { bankAccountsQuery, creditCardBillsQuery } from "@/data/bank/queries";
  import {
    investmentsQuery,
    investmentTransactionsQuery,
  } from "@/data/investments/queries";
  import {
    groupHoldingsByBroker,
    isCryptoPosition,
    type BrokerHoldings,
  } from "@/data/investments/holding-groups";
  import { shortBrokerName } from "@/data/investments/brokers";
  import { assetsOf } from "@/data/assets/ownership";
  import type { ManualAssetRow } from "@/data/assets/types";
  import { isManualBank, isSettledManualAsset } from "@/data/assets/net-worth";
  import type { ApiClient } from "@/shared/api/client";
  import { manualBankName, shortInstitutionName } from "@/shared/ui/bank-logo";
  import { isFailedWithoutData } from "@/shared/api/query-state";
  import {
    formatCompactTwd,
    formatCurrency,
    formatDate,
    rateMap,
    normalizeFinancialDate,
  } from "@/shared/format/financial";
  import { investmentPerformance } from "@taiwan-fin-hub/shared";
  import { ownerTabsQuery } from "@/data/assets/owners";
  import OwnerTabs from "./components/OwnerTabs.svelte";
  import { tick } from "svelte";
  import { fade } from "svelte/transition";
  import NetWorthSummary, {
    type AssetSection,
  } from "@/shared/ui/NetWorthSummary.svelte";
  import { createAssetSync } from "@/data/assets/asset-sync.svelte";
  import Button from "@/shared/ui/Button.svelte";
  import EmptyState from "@/shared/ui/EmptyState.svelte";
  import {
    ChartBar,
    ChartLine,
    ChartPie,
    ChevronRight,
    Plus,
  } from "@lucide/svelte";
  import { moneyState } from "@/shared/state/money-visibility.svelte";
  import AssetMark from "./components/AssetMark.svelte";
  import AssetPieChart from "./components/AssetPieChart.svelte";
  import HoldingsPie from "./components/HoldingsPie.svelte";
  import {
    accountsTrend,
    brokersTrend,
    categoryTrend,
    householdTrend,
    manualTrend,
    holdingItems,
    pieSlices,
    sumSeries,
  } from "./model/asset-chart";
  import AssetSwitcher, {
    type SwitcherItem,
  } from "./components/AssetSwitcher.svelte";
  import InvestmentHoldings from "./components/InvestmentHoldings.svelte";
  import InstitutionDetails from "./components/InstitutionDetails.svelte";
  import InvestmentWorkspace from "./components/InvestmentWorkspace.svelte";
  import ManualAssets from "./ManualAssets.svelte";
  import InsuranceSummaryCard from "./components/InsuranceSummaryCard.svelte";
  import { calculateAssetSummary } from "./model/summary";
  import { formatUnrealizedPnlPercent } from "./model/investment-display";
  import type { InstitutionAssetGroup } from "./model/summary";

  type LedgerItem =
    | { key: "all"; kind: "all"; label: "全部" }
    | {
        key: string;
        kind: "institution";
        label: string;
        group: InstitutionAssetGroup;
        /** 同一家只有信用卡是自動更新時，手動維護的存款也放在一起。 */
        assets: ManualAssetRow[];
      }
    | {
        key: string;
        kind: "manual-bank";
        label: string;
        assets: ManualAssetRow[];
      }
    | {
        key: string;
        kind: "investments";
        label: string;
        /** 一個證券戶一個；只剩交易紀錄時沒有持股。 */
        broker: BrokerHoldings | null;
      }
    | { key: "crypto"; kind: "crypto"; label: "加密貨幣" }
    | { key: "manual-assets"; kind: "manual-assets"; label: "其他資產" };

  let { api, openInsurance }: { api: ApiClient; openInsurance: () => void } =
    $props();

  const bank = createQuery(() => bankAccountsQuery(() => api));
  const bills = createQuery(() => creditCardBillsQuery(() => api));
  const investments = createQuery(() => investmentsQuery(() => api));
  const trades = createQuery(() => investmentTransactionsQuery(() => api));
  const manual = createQuery(() => manualAssetsQuery(() => api));
  const sync = createAssetSync(() => api);
  const rates = createQuery(() => exchangeRatesQuery(() => api));
  const ownerTabs = createQuery(() => ownerTabsQuery(() => api));
  const tabs = $derived(
    ownerTabs.data ?? [
      { id: "me", name: "我的", kind: "personal" as const, sortOrder: 0 },
    ],
  );

  let owner = $state<BudgetOwner>(lastOwner);
  const shown = $derived(
    assetsOf(owner, {
      accounts: bank.data ?? [],
      investments: investments.data ?? [],
      trades: trades.data ?? [],
      manual: manual.data ?? [],
    }),
  );
  function selectOwner(next: BudgetOwner) {
    owner = next;
    lastOwner = next;
    selectedKey = undefined;
    pieMode = undefined;
  }
  const summary = $derived(
    calculateAssetSummary({
      bank: { accounts: shown.accounts, transactions: [] },
      investments: shown.investments,
      manualAssets: shown.manual,
      rates: rates.data,
    }),
  );
  const rateLookup = $derived(rateMap(rates.data));
  const { cryptoPositions, cryptoHoldingCount } = $derived(summary);
  // 清單含只追蹤的證券戶；合計與筆數由 summary 排除。
  const securityPositions = $derived(
    shown.investments.filter((row) => !isCryptoPosition(row)),
  );
  const exchangeCount = $derived(
    new Set(cryptoPositions.map((row) => row.connectorId)).size,
  );
  const brokerGroups = $derived(
    groupHoldingsByBroker(securityPositions, rateLookup),
  );
  const countedBrokers = $derived(
    brokerGroups.filter((group) => !group.trackedOnly),
  );
  // 證券持股都賣光時仍保留投資入口，交易紀錄分頁才看得到歷史交易。
  const showInvestments = $derived(
    brokerGroups.length > 0 || shown.trades.length > 0,
  );
  const loading = $derived(
    bank.isPending ||
      investments.isPending ||
      manual.isPending ||
      rates.isPending,
  );
  const failed = $derived(
    [bank, investments, manual, rates].some(isFailedWithoutData),
  );
  const manualValue = (rows: readonly ManualAssetRow[]) =>
    rows.reduce(
      (sum, asset) =>
        sum +
        (asset.value ?? 0) *
          (asset.currency === "TWD" ? 1 : (rateLookup[asset.currency] ?? 0)),
      0,
    );
  // 不能自動連線的銀行以手動資產維護餘額，仍與其他銀行並列。
  const manualBanks = $derived(
    [
      ...new Set(
        shown.manual.flatMap((asset) => manualBankName(asset.name) ?? []),
      ),
    ].map((label) => ({
      label,
      assets: shown.manual.filter(
        (asset) => manualBankName(asset.name) === label,
      ),
    })),
  );
  const otherManual = $derived(
    shown.manual.filter((asset) => !isManualBank(asset)),
  );
  let selectedKey = $state<string>();
  const institutionItems = $derived(
    summary.institutionGroups.map((group) => ({
      key: group.key,
      kind: "institution" as const,
      label: group.institution,
      group,
      assets:
        group.accounts.length || group.trackedOnly
          ? []
          : (manualBanks.find(
              (bank) => bank.label === shortInstitutionName(group.institution),
            )?.assets ?? []),
    })),
  );
  /** 自動更新與手動維護的銀行一起依金額排。 */
  const bankItems = $derived<LedgerItem[]>(
    [
      ...institutionItems
        .filter((item) => !item.group.trackedOnly)
        .map((item) => ({
          item,
          value: item.group.assetTotalTwd + manualValue(item.assets),
        })),
      ...manualBanks
        .filter(
          (bank) =>
            !institutionItems.some((item) => item.assets === bank.assets),
        )
        .map((bank) => ({
          item: {
            key: `manual-bank:${bank.label}`,
            kind: "manual-bank" as const,
            ...bank,
          },
          value: manualValue(bank.assets),
        })),
    ]
      .sort((a, b) => b.value - a.value)
      .map(({ item }) => item),
  );
  const brokerItem = (group: BrokerHoldings): LedgerItem => ({
    key: group.broker ? `broker:${group.key}` : "investments",
    kind: "investments",
    label: group.broker
      ? shortBrokerName(group.name)
      : brokerGroups.length > 1
        ? group.name
        : "投資",
    broker: group,
  });
  const ledgerItems = $derived<LedgerItem[]>([
    { key: "all", kind: "all", label: "全部" } as const,
    ...bankItems,
    ...countedBrokers.map(brokerItem),
    ...(showInvestments && !brokerGroups.length
      ? ([
          {
            key: "investments",
            kind: "investments",
            label: "投資",
            broker: null,
          },
        ] as const)
      : []),
    ...(cryptoPositions.length > 0
      ? ([{ key: "crypto", kind: "crypto", label: "加密貨幣" }] as const)
      : []),
    // 還沒有其他資產時不佔位置，要新增時才出現。
    ...(otherManual.length > 0 || selectedKey === "manual-assets"
      ? ([
          { key: "manual-assets", kind: "manual-assets", label: "其他資產" },
        ] as const)
      : []),
    // 不計入的只供查看，排在最後。
    ...institutionItems.filter((item) => item.group.trackedOnly),
    ...brokerGroups.filter((group) => group.trackedOnly).map(brokerItem),
  ]);
  /** 沒有對到證券戶的交易（例如已經賣光的）放在第一戶，才不會看不到。 */
  function tradesOf(broker: BrokerHoldings | null) {
    if (!broker || brokerGroups.length === 1) return shown.trades;
    const keyOf = (row: { brokerNo?: string; brokerAccount?: string }) =>
      row.brokerNo && row.brokerAccount
        ? `${row.brokerNo}|${row.brokerAccount}`
        : "";
    const first = (countedBrokers[0] ?? brokerGroups[0])?.key;
    return shown.trades.filter((row) => {
      const key = keyOf(row);
      return brokerGroups.some((group) => group.key === key)
        ? key === broker.key
        : broker.key === first;
    });
  }

  // 每次進入頁面都從末四碼開始，切換金融機構時沿用。
  let showAccountNumbers = $state(false);
  const activeKey = $derived(
    selectedKey && ledgerItems.some((item) => item.key === selectedKey)
      ? selectedKey
      : ledgerItems[0]?.key,
  );
  const activeItem = $derived(
    ledgerItems.find((item) => item.key === activeKey),
  );

  const fadeMs = matchMedia("(prefers-reduced-motion: reduce)").matches
    ? 0
    : 180;
  let ledger = $state<HTMLElement>();
  let otherAssets = $state<{ openAdd: () => void }>();
  const ownerEmpty = $derived(
    owner !== "me" &&
      !shown.accounts.length &&
      !shown.investments.length &&
      !shown.manual.length,
  );
  async function addFirstAsset() {
    select("manual-assets");
    await tick();
    otherAssets?.openAdd();
  }
  async function openAsset(section: AssetSection) {
    selectedKey =
      section === "bank"
        ? bankItems.find(
            (item) =>
              item.kind === "manual-bank" ||
              (item.kind === "institution" &&
                (item.group.accounts.length || item.assets.length)),
          )?.key
        : section === "investments"
          ? ledgerItems.find((item) => item.kind === "investments")?.key
          : section;
    await tick();
    ledger?.scrollIntoView({ block: "start" });
    document.getElementById("asset-heading")?.focus({ preventScroll: true });
  }

  const paymentTarget = window.history.state?.paymentTarget as
    { accountId: string; dueDate: string } | undefined;

  async function openPayment(accountId: string, dueDate: string) {
    selectOwner(
      bank.data?.find((account) => account.id === accountId)?.owner ?? "me",
    );
    const group = summary.institutionGroups.find(
      (group) =>
        group.cards.some((card) => card.id === accountId) ||
        group.loans.some((loan) => loan.id === accountId),
    );
    if (!group) return openAsset("bank");
    selectedKey = group.key;
    await tick();
    let target = document.getElementById("loan-" + accountId);
    if (!target) {
      const list = document.getElementById("card-bills");
      if (!(list instanceof HTMLDetailsElement)) return;
      list.open = true;
      const bill = bills.data?.find(
        (row) =>
          row.accountId === accountId &&
          normalizeFinancialDate(row.paymentDueDate ?? undefined).slice(
            0,
            10,
          ) === dueDate,
      );
      target =
        (bill && document.getElementById("bill-" + bill.id)) ??
        list.querySelector("summary");
    }
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  }

  let pendingSection = window.history.state?.assetSection as
    AssetSection | undefined;
  $effect(() => {
    if (!loading && !failed && pendingSection && ledgerItems.length) {
      if (paymentTarget && bills.isPending) return;
      const section = pendingSection;
      pendingSection = undefined;
      // 總覽只列自己的資產。
      selectOwner("me");
      if (paymentTarget)
        void openPayment(paymentTarget.accountId, paymentTarget.dueDate);
      else void openAsset(section);
    }
  });

  function institutionCounts(
    group: (typeof summary.institutionGroups)[number],
  ) {
    return [
      [group.depositAccountCount, "帳戶"],
      [group.loans.length, "貸款"],
      [group.cardAccountCount, "信用卡"],
    ]
      .filter(([count]) => count)
      .map(([count, label]) => `${count} ${label}`)
      .concat(
        group.trackedOnly
          ? "不計入"
          : group.trackedOnlyTotalTwd
            ? "部分不計入"
            : [],
      )
      .join(" · ");
  }

  function brokerDetail(broker: BrokerHoldings | null) {
    if (!broker) return "只有交易紀錄";
    const performance = investmentPerformance(broker.positions, rateLookup);
    return (
      `${broker.visibleCount} 檔` +
      // 沒填齊時只算得到一部分，不能當成整體的報酬率。
      (performance && performance.counted === performance.total
        ? ` · 未實現${formatUnrealizedPnlPercent({ costBasis: performance.cost, unrealizedPnl: performance.pnl })}`
        : "") +
      (broker.trackedOnly ? " · 不計入" : "")
    );
  }

  function institutionAmount(
    group: (typeof summary.institutionGroups)[number],
  ) {
    if (!group.accounts.length) return "—";
    return formatCurrency(
      group.trackedOnly ? group.trackedOnlyTotalTwd : group.assetTotalTwd,
    );
  }
  function institutionDebts(group: InstitutionAssetGroup) {
    if (group.trackedOnly) return "";
    return [
      group.cards.length &&
        (group.hasUnknownCardBalance
          ? "信用卡資料不完整"
          : Math.round(group.debtTotalTwd) &&
            `${group.debtTotalTwd < 0 ? "多繳" : "卡費"} ${formatCurrency(Math.abs(group.debtTotalTwd))}`),
      group.loans.length &&
        (group.hasUnknownLoanBalance
          ? "貸款資料不完整"
          : `貸款 ${formatCurrency(group.loanDebtTotalTwd)}`),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  function manualBankDetail(assets: readonly ManualAssetRow[]) {
    const balances = assets
      .map((asset) => formatCurrency(asset.value ?? 0, asset.currency))
      .join("、");
    const date = assets.map((asset) => asset.date ?? "").sort()[0];
    return `${balances}${date ? ` · ${formatDate(date)} 的餘額` : ""}`;
  }

  const switchable = $derived(
    ledgerItems.filter((item) => item.kind !== "all"),
  );
  const switcherItems = $derived(
    ledgerItems.map((item): SwitcherItem => {
      const base = { key: item.key, kind: item.kind, label: item.label };
      if (item.kind === "institution") {
        const { group, assets } = item;
        return {
          ...base,
          detail: [
            assets.length ? manualBankDetail(assets) : "",
            institutionCounts(group),
          ]
            .filter(Boolean)
            .join(" · "),
          amount: assets.length
            ? formatCurrency(manualValue(assets))
            : institutionAmount(group),
          brief: group.trackedOnly
            ? "不計入"
            : assets.length || group.accounts.length
              ? formatCompactTwd(group.assetTotalTwd + manualValue(assets))
              : group.cards.length
                ? "信用卡"
                : "",
          note: institutionDebts(group),
          muted: group.trackedOnly,
        };
      }
      const muted = item.kind === "investments" && !!item.broker?.trackedOnly;
      const [detail, amount] =
        item.kind === "all"
          ? [`${switchable.length} 個項目`, summary.grossAssets]
          : item.kind === "investments"
            ? [brokerDetail(item.broker), item.broker?.totalTwd ?? 0]
            : item.kind === "crypto"
              ? [
                  `${cryptoHoldingCount} 項 · ${exchangeCount} 個交易所`,
                  summary.cryptoTotal,
                ]
              : item.kind === "manual-bank"
                ? [manualBankDetail(item.assets), manualValue(item.assets)]
                : [
                    `${otherManual.filter((asset) => !isSettledManualAsset(asset)).length} 筆 · 自己填的金額`,
                    manualValue(otherManual),
                  ];
      return {
        ...base,
        label: item.kind === "all" ? "全部資產" : item.label,
        detail,
        amount: formatCurrency(amount),
        brief: muted ? "不計入" : formatCompactTwd(amount),
        note: "",
        muted,
      };
    }),
  );
  type SummaryView = "bar" | "trend" | "pie";
  const views = [
    { key: "bar", label: "長條", icon: ChartBar },
    { key: "trend", label: "走勢", icon: ChartLine },
    { key: "pie", label: "圓餅", icon: ChartPie },
  ] as const;
  const viewKey = "taiwan-fin-hub-assets-view";
  let view = $state<SummaryView>(
    (() => {
      try {
        const saved = localStorage.getItem(viewKey);
        return views.find((item) => item.key === saved)?.key ?? "bar";
      } catch {
        return "bar";
      }
    })(),
  );
  function setView(next: SummaryView) {
    view = next;
    try {
      localStorage.setItem(viewKey, next);
    } catch {
      /* 無法保存時只影響下次開啟的預設 */
    }
  }

  const history = createQuery(() => ({
    ...netWorthHistoryQuery(() => api, owner === "me" ? "mine" : "all"),
    enabled: view === "trend",
  }));
  const accountHistory = createQuery(() => ({
    ...accountHistoryQuery(() => api),
    enabled: view === "trend",
  }));

  // 沒有選證券戶時看計入資產的那幾戶。
  const activeBroker = $derived(
    (activeItem?.kind === "investments" ? activeItem.broker : null) ??
      (countedBrokers.length === 1 ? countedBrokers[0] : undefined),
  );
  /** 只有一戶計入時，它的走勢就是「投資」的走勢。 */
  const singleBroker = $derived(
    Boolean(activeBroker?.broker) &&
      !(countedBrokers.length === 1 && activeBroker === countedBrokers[0]),
  );
  const brokerHistory = createQuery(() => ({
    ...brokerHistoryQuery(() => api),
    enabled: view === "trend" && (singleBroker || owner !== "me"),
  }));
  const brokerLabelText = $derived(
    activeBroker?.broker ? shortBrokerName(activeBroker.name) : "全部證券戶",
  );
  /** 選了證券戶就看持股組合，其他看各家資產；也可以自己切換。 */
  let pieMode = $state<"overview" | "holdings">();
  const holdingsPie = $derived(
    (pieMode ??
      (activeItem?.kind === "investments" ? "holdings" : "overview")) ===
      "holdings",
  );
  const holdings = $derived(
    holdingItems(
      activeBroker?.positions ??
        countedBrokers.flatMap((group) => group.positions),
      rateLookup,
    ),
  );
  function select(key: string) {
    selectedKey = key;
    pieMode = undefined;
  }

  const trend = $derived.by(() => {
    if (view !== "trend" || !activeItem) return [];
    if (activeItem.kind === "investments" && singleBroker)
      return sumSeries(
        (brokerHistory.data ?? [])
          .filter((row) => row.broker === activeBroker?.key)
          .map((row) => ({
            series: row.broker,
            date: row.date,
            value: row.netWorth,
          })),
      );
    // 總市值的走勢只算自己的，家人的由他的證券戶加總。
    if (activeItem.kind === "investments" && owner !== "me")
      return brokersTrend(
        brokerHistory.data ?? [],
        countedBrokers.map((group) => group.key),
      );
    if (activeItem.kind === "all" && owner !== "me")
      return householdTrend({
        accounts: accountHistory.data ?? [],
        accountIds: shown.accounts.map((account) => account.id),
        brokers: brokerHistory.data ?? [],
        brokerKeys: countedBrokers.map((group) => group.key),
        history: history.data ?? [],
        manualAssets: shown.manual,
      });
    if (activeItem.kind === "manual-bank")
      return manualTrend(history.data ?? [], activeItem.assets);
    if (activeItem.kind === "institution" && activeItem.assets.length)
      return manualTrend(history.data ?? [], activeItem.assets);
    if (activeItem.kind === "manual-assets")
      return manualTrend(history.data ?? [], otherManual);
    if (activeItem.kind !== "institution")
      return categoryTrend(history.data ?? [], activeItem.kind);
    const { accounts } = activeItem.group;
    return accountsTrend(
      accountHistory.data ?? [],
      accounts.map((account) => account.id),
    );
  });
  const trendQuery = $derived(
    activeItem?.kind === "institution" && !activeItem.assets.length
      ? accountHistory
      : activeItem?.kind === "investments" && (singleBroker || owner !== "me")
        ? brokerHistory
        : history,
  );

  /** 與長條相同的三種顏色；銀行之間再以深淺區分。 */
  const colorOf = (item: LedgerItem, index = 0) =>
    item.kind === "investments"
      ? `color-mix(in oklab, var(--chart-stock, #6574cd) ${Math.max(
          40,
          100 -
            Math.max(
              0,
              countedBrokers.findIndex((group) => group === item.broker),
            ) *
              20,
        )}%, var(--color-paper))`
      : item.kind === "crypto"
        ? "var(--chart-crypto, #c0703a)"
        : item.kind === "manual-assets"
          ? "var(--chart-manual, #b5853f)"
          : `color-mix(in oklab, var(--color-steel) ${Math.max(40, 100 - index * 14)}%, var(--color-paper))`;
  const bankCodeOf = (key: string) =>
    key.startsWith("bank:") ? key.slice(5) : null;
  const pieItems = $derived(
    switchable.map((item, index) => ({
      key: item.key,
      kind: item.kind,
      label: item.label,
      bankCode: bankCodeOf(item.key),
      color: colorOf(item, index),
      value:
        item.kind === "institution"
          ? item.group.assetTotalTwd + manualValue(item.assets)
          : item.kind === "investments"
            ? item.broker && !item.broker.trackedOnly
              ? item.broker.totalTwd
              : 0
            : item.kind === "crypto"
              ? summary.cryptoTotal
              : manualValue(
                  item.kind === "manual-bank" ? item.assets : otherManual,
                ),
    })),
  );
  const shares = $derived(
    new Map(pieSlices(pieItems).map((slice) => [slice.key, slice.share])),
  );
</script>

{#snippet manualBankCard(label: string)}
  <div
    class="mb-4 rounded-xl border border-border bg-card px-4 pt-3 pb-1 md:px-5"
  >
    <ManualAssets
      {api}
      variant="embedded"
      hideSummary
      heading="帳戶餘額"
      showAccountToggle
      bind:showAccountNumbers
      include={(asset) =>
        (asset.owner ?? "me") === owner && manualBankName(asset.name) === label}
    />
  </div>
{/snippet}

{#snippet viewControls()}
  <div
    role="group"
    aria-label="淨資產的檢視方式"
    class="flex rounded-lg bg-ink/5 p-0.5"
  >
    {#each views as option (option.key)}
      {@const Icon = option.icon}
      <button
        type="button"
        aria-pressed={view === option.key}
        onclick={() => setView(option.key)}
        class={`flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-caption font-medium ${view === option.key ? "bg-steel-solid text-white" : "text-subtle hover:text-ink"}`}
        ><Icon class="size-4" aria-hidden="true" />{option.label}</button
      >
    {/each}
  </div>
{/snippet}

{#snippet brokerPicker()}
  {#if brokerGroups.length > 1}
    <div role="group" aria-label="選擇證券戶" class="mb-4 flex flex-wrap gap-2">
      {#if countedBrokers.length !== 1}
        {@render brokerChip("all", "全部", activeBroker === undefined, false)}
      {/if}
      {#each ledgerItems as item (item.key)}
        {#if item.kind === "investments" && item.broker}
          {@render brokerChip(
            item.key,
            item.label,
            item.broker === activeBroker,
            item.broker.trackedOnly,
          )}
        {/if}
      {/each}
    </div>
  {/if}
{/snippet}

{#snippet brokerChip(
  key: string,
  label: string,
  selected: boolean,
  trackedOnly: boolean,
)}
  <button
    type="button"
    aria-pressed={selected}
    onclick={() => {
      select(key);
      pieMode = "holdings";
    }}
    class={`flex min-h-10 cursor-pointer items-center gap-2 rounded-full border py-1 pr-3.5 text-sm ${key === "all" ? "pl-3.5" : "pl-1.5"} ${selected ? "border-steel bg-steel/12 font-semibold" : "border-border text-subtle hover:text-ink"}`}
  >
    {#if key !== "all"}
      <span class="size-7 shrink-0"
        ><AssetMark kind="institution" name={label} /></span
      >
    {/if}
    {label}{#if trackedOnly}<span class="text-caption font-normal text-subtle"
        >不計入</span
      >{/if}
  </button>
{/snippet}

{#snippet trendChart()}
  {#await import("./components/AssetTrendChart.svelte")}
    <p class="grid h-72 place-items-center text-sm text-subtle">載入走勢中…</p>
  {:then module}
    <module.default
      points={trend}
      label={activeItem?.kind === "all"
        ? "全部資產"
        : (activeItem?.label ?? "")}
      today={sync.today}
      color={activeItem ? colorOf(activeItem) : "var(--color-steel)"}
      loading={trendQuery.isPending}
      failed={isFailedWithoutData(trendQuery)}
    />
  {:catch}
    <p class="grid h-72 place-items-center text-sm text-subtle">
      走勢暫時無法載入。
    </p>
  {/await}
{/snippet}

{#snippet pieChart()}
  {#if showInvestments}
    <div
      role="group"
      aria-label="圓餅的內容"
      class="mb-4 flex w-full rounded-lg bg-ink/5 p-0.5 sm:w-fit"
    >
      {#each [{ label: "各家資產", holdings: false }, { label: "持股組合", holdings: true }] as option (option.label)}
        {@const selected = holdingsPie === option.holdings}
        <button
          type="button"
          aria-pressed={selected}
          onclick={() => (pieMode = option.holdings ? "holdings" : "overview")}
          class={`min-h-9 flex-1 cursor-pointer rounded-md px-4 text-caption font-medium whitespace-nowrap ${selected ? "bg-card text-ink shadow-xs" : "text-subtle hover:text-ink"}`}
          >{option.label}</button
        >
      {/each}
    </div>
  {/if}
  {#if holdingsPie}
    {@render brokerPicker()}
    {#key activeBroker?.key}
      <HoldingsPie items={holdings} label={brokerLabelText} />
    {/key}
  {:else}
    <AssetPieChart
      items={pieItems}
      active={activeKey === "all" ? null : (activeKey ?? null)}
      activeLabel={activeItem?.label ?? ""}
      onselect={(key) => select(key ?? "all")}
    />
  {/if}
{/snippet}

{#if loading}
  <EmptyState
    title="載入資產明細中"
    body="正在彙整銀行、信用卡、投資與其他資產。"
  />
{:else if failed}
  <EmptyState
    alert
    title="無法載入資產明細"
    body="部分必要資料目前無法取得，請稍後再試。"
  />
{:else}
  <div class="grid min-w-0 max-w-full gap-6">
    <OwnerTabs {api} {tabs} {owner} label="誰的資產" onSelect={selectOwner} />
    {#if summary.missingCurrencies.length > 0}
      <div
        class="rounded-xl border border-coral/25 bg-coral/5 px-4 py-3 text-sm text-ink"
        role="status"
      >
        <p class="font-semibold">部分外幣還沒算進台幣總額</p>
        <p class="mt-1 text-caption text-subtle">
          缺少 {summary.missingCurrencies.join("、")} 匯率；原本的外幣金額仍會顯示。
        </p>
      </div>
    {/if}

    <NetWorthSummary
      {openAsset}
      controls={viewControls}
      chart={view === "trend"
        ? trendChart
        : view === "pie"
          ? pieChart
          : undefined}
      {summary}
      today={sync.today}
      latestAssetSync={sync.latestAssetSync}
      baseline={rates.data && owner === "me"
        ? sync.latestSyncReport.data?.previousMonthNetWorth
        : undefined}
    />

    {#if ledgerItems.length === 0}
      <EmptyState
        title="尚無資產資料"
        body="完成資料來源同步，或新增一筆其他資產後即可在此查看。"
      />
    {:else}
      <section
        bind:this={ledger}
        class="min-w-0 scroll-mt-24 border-t border-ink/10 pt-5"
        aria-label="資產明細"
      >
        <AssetSwitcher
          items={switcherItems.slice(1)}
          overview={switcherItems[0]!}
          active={activeKey ?? ""}
          onselect={select}
        />
        {#key activeKey}
          <div class="pt-6" in:fade={{ duration: fadeMs }}>
            {#if activeItem?.kind === "all" && ownerEmpty}
              <div
                class="rounded-xl border border-border bg-card px-5 py-6 text-sm"
              >
                <p class="font-semibold">這個分頁還沒有資產</p>
                <p class="mt-1 text-subtle">
                  已連接的帳戶可以改到這個分頁；沒有連接的存款或投資，先手動填金額。
                </p>
                <Button class="mt-4" variant="primary" onclick={addFirstAsset}
                  >新增一筆</Button
                >
              </div>
            {:else if activeItem?.kind === "all"}
              <!-- 每一家的金額與占比，點了就切到那一家。 -->
              <ul
                class="divide-y divide-border rounded-xl border border-border bg-card px-4 md:px-5 lg:grid lg:grid-cols-2 lg:gap-x-10 lg:divide-y-0"
              >
                {#each switcherItems.slice(1) as item (item.key)}
                  {@const share = shares.get(item.key)}
                  <li class="lg:border-b lg:border-border lg:last:border-b-0">
                    <button
                      type="button"
                      class="flex w-full cursor-pointer items-center gap-3 py-3 text-left"
                      onclick={() => select(item.key)}
                    >
                      <span class="size-10 shrink-0"
                        ><AssetMark
                          kind={item.kind}
                          name={item.label}
                          bankCode={bankCodeOf(item.key)}
                        /></span
                      >
                      <span class="min-w-0 flex-1">
                        <span class="block truncate text-sm font-semibold"
                          >{item.label}</span
                        >
                        <span class="block truncate text-caption text-subtle"
                          >{item.detail}</span
                        >
                      </span>
                      <span class="shrink-0 text-right">
                        <span
                          class={`block text-base font-medium tabular-nums ${item.muted ? "text-subtle" : ""}`}
                          >{item.amount}</span
                        >
                        <span
                          class="block text-caption tabular-nums text-subtle"
                          >{share === undefined || moneyState.hidden
                            ? ""
                            : share < 0.01
                              ? "占不到 1%"
                              : `占 ${Math.round(share * 100)}%`}</span
                        >
                      </span>
                      <ChevronRight
                        class="size-4 shrink-0 text-ink/30"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                {/each}
              </ul>
              {#if !otherManual.length}
                <button
                  type="button"
                  class="mt-3 inline-flex min-h-10 cursor-pointer items-center gap-1.5 text-sm font-semibold text-steel hover:text-steel/80"
                  onclick={addFirstAsset}
                  ><Plus class="size-4" aria-hidden="true" />新增其他資產<span
                    class="font-normal text-subtle">房子、車子等</span
                  ></button
                >
              {/if}
            {:else if activeItem?.kind === "institution"}
              {#if activeItem.assets.length}
                {@render manualBankCard(shortInstitutionName(activeItem.label))}
              {/if}
              <InstitutionDetails
                group={activeItem.group}
                bills={bills.data ?? []}
                billsPending={bills.isPending}
                billsError={isFailedWithoutData(bills)}
                {api}
                accounts={bank.data ?? []}
                bind:showAccountNumbers
                {tabs}
              />
            {:else if activeItem?.kind === "investments"}
              <InvestmentWorkspace
                {api}
                positions={activeItem.broker?.positions ?? []}
                rates={rateLookup}
                trades={tradesOf(activeItem.broker)}
                tradesPending={trades.isPending}
                tradesError={isFailedWithoutData(trades)}
                {tabs}
              />
            {:else if activeItem?.kind === "crypto"}
              <div
                class="rounded-xl border border-border bg-card px-4 pb-1 md:px-5"
              >
                <InvestmentHoldings
                  positions={cryptoPositions}
                  rates={rateLookup}
                  grouped
                />
              </div>
            {:else if activeItem?.kind === "manual-assets"}
              <div
                class="rounded-xl border border-border bg-card px-4 pt-3 pb-1 md:px-5"
              >
                <div class="flex items-center justify-between gap-3">
                  <h3 class="text-sm font-semibold">資產與金額</h3>
                  <button
                    type="button"
                    class="min-h-10 text-sm font-medium text-steel hover:text-steel/80"
                    onclick={() => otherAssets?.openAdd()}>新增資產</button
                  >
                </div>
                <ManualAssets
                  bind:this={otherAssets}
                  {api}
                  variant="embedded"
                  hideSummary
                  {owner}
                  include={(asset) =>
                    (asset.owner ?? "me") === owner && !isManualBank(asset)}
                />
              </div>
            {:else if activeItem?.kind === "manual-bank"}
              {@render manualBankCard(activeItem.label)}
            {/if}
          </div>
        {/key}
      </section>
    {/if}
  </div>
{/if}
<InsuranceSummaryCard {api} onOpen={openInsurance} />
