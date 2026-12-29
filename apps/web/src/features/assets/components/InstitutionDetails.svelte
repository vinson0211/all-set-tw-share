<script lang="ts">
  import type { BankAccountRow, CreditCardBillRow } from "@/data/bank/types";
  import {
    groupCardAccounts,
    groupDepositAccounts,
  } from "@/data/bank/account-groups";
  import type { ApiClient } from "@/shared/api/client";
  import type { BudgetOwnerTab } from "@taiwan-fin-hub/shared";
  import {
    formatBankAccountName,
    formatCurrency,
    formatDate,
  } from "@/shared/format/financial";
  import {
    depositAccountLabel,
    depositAccountTitle,
    depositBankCode,
  } from "../model/account-number";
  import { cardPayment } from "../model/card-payment";
  import type { InstitutionAssetGroup } from "../model/summary";
  import CopyAccountButton from "./CopyAccountButton.svelte";
  import FillAccountNumber from "./FillAccountNumber.svelte";
  import PaymentAccountSelect from "./PaymentAccountSelect.svelte";
  import OwnerSelect from "./OwnerSelect.svelte";

  let {
    group,
    bills,
    billsPending = false,
    billsError = false,
    api,
    accounts = [],
    showAccountNumbers = $bindable(false),
    tabs = [],
  }: {
    group: InstitutionAssetGroup;
    bills: CreditCardBillRow[];
    billsPending?: boolean;
    billsError?: boolean;
    /** 提供時可設定信用卡與貸款的扣款帳戶。 */
    api?: ApiClient;
    /** 所有帳戶，作為扣款帳戶的選項。 */
    accounts?: BankAccountRow[];
    /** 顯示完整存款帳號；關閉時只顯示末四碼。 */
    showAccountNumbers?: boolean;
    tabs?: BudgetOwnerTab[];
  } = $props();

  const cardsById = $derived(
    new Map(group.cards.map((card) => [card.id, card])),
  );
  const depositGroups = $derived(groupDepositAccounts(group.accounts));
  const cardGroups = $derived(groupCardAccounts(group.cards));

  /** 多幣別信用卡帳戶去掉名稱結尾的幣別，例如「永豐信用卡（JPY）」。 */
  function cardGroupName(members: BankAccountRow[]) {
    const first = members[0]!;
    const name = first.accountName ?? formatBankAccountName(first);
    return members.length > 1
      ? name.replace(new RegExp(`\\s*[（(]${first.currency}[)）]$`, "i"), "")
      : name;
  }

  function cardAmount(card: BankAccountRow) {
    return card.balance == null
      ? "剩餘應繳金額未取得"
      : formatCurrency(card.balance, card.currency);
  }

  /** 單一幣別顯示幣別；同一帳號的多幣別改標示帳戶類型，幣別逐列列在下方。 */
  function depositGroupDetail(members: BankAccountRow[]) {
    const currencies = members.map((account) => account.currency);
    const label =
      members.length === 1
        ? currencies[0]
        : currencies.includes("TWD")
          ? "多幣別帳戶"
          : "外幣帳戶";
    const asOfAt = members
      .map((account) => account.asOfAt)
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1);
    return asOfAt
      ? `${label} · 更新 ${formatDate(asOfAt)}`
      : `${label} · 尚未取得更新時間`;
  }

  /** 只同步餘額的帳戶說明；多幣別帳戶只有部分幣別受限時標示幣別。 */
  function balanceOnlyNotice(members: BankAccountRow[]) {
    const limited = members.filter(
      (account) => account.transactionsUnavailableReason === "no_permission",
    );
    if (limited.length === 0) return null;
    const currencies =
      limited.length < members.length
        ? `${limited.map((account) => account.currency).join("、")} `
        : "";
    return `${currencies}只同步餘額：網路銀行會員權限無法查詢交易明細，可向銀行申請帳戶查詢權限後重新同步。`;
  }
  const institutionBills = $derived(
    bills
      .filter((bill) => cardsById.has(bill.accountId))
      .sort((a, b) => b.billingPeriod.localeCompare(a.billingPeriod)),
  );

  function billAccountName(bill: CreditCardBillRow) {
    const card = cardsById.get(bill.accountId);
    return card?.accountName ?? card?.institutionName ?? "信用卡帳戶";
  }

  function cardPaymentLabel(card: BankAccountRow) {
    if (card.balance != null && card.balance > 0) return "多繳了，不用繳款";
    const bill = institutionBills.find((item) => item.accountId === card.id);
    if (!bill) {
      if (card.paymentDueDate)
        return `繳款期限 ${formatDate(card.paymentDueDate)}`;
      return card.balance == null ? "繳款期限待同步" : "繳款期限尚未提供";
    }
    const { status, remaining } = cardPayment(bill);
    const dueDate = bill.paymentDueDate ?? card.paymentDueDate;
    const detail = dueDate ? `${status} · 期限 ${formatDate(dueDate)}` : status;
    return remaining == null
      ? detail
      : `本期待繳 ${formatCurrency(remaining, bill.currency)}\n${detail}`;
  }

  function loanPaymentLabel(loan: BankAccountRow) {
    const details = [
      loan.loanInterestRate != null ? `利率 ${loan.loanInterestRate}%` : null,
      loan.loanPaymentAmount != null
        ? `本期應繳 ${formatCurrency(loan.loanPaymentAmount, loan.currency)}`
        : null,
      loan.loanPaymentStatus === "collection_incomplete"
        ? loan.paymentDueDate
          ? `扣款未完成 · 期限 ${formatDate(loan.paymentDueDate)}`
          : "扣款未完成"
        : loan.paymentDueDate
          ? `期限 ${formatDate(loan.paymentDueDate)}`
          : null,
      loan.loanInstallmentsPaid != null && loan.loanInstallmentsTotal != null
        ? `已繳 ${loan.loanInstallmentsPaid} / 共 ${loan.loanInstallmentsTotal} 期`
        : null,
    ].filter((value): value is string => value !== null);
    return details.join(" · ") || "貸款明細尚未提供";
  }
</script>

{#snippet ownerSelect(members: BankAccountRow[], name: string)}
  {#if api}
    <OwnerSelect
      {api}
      targets={members.map((member) => ({
        kind: "bank",
        accountId: member.id,
      }))}
      owner={members[0]!.owner ?? "me"}
      label={`${group.institution} ${name} `}
      {tabs}
    />
  {/if}
{/snippet}

{#snippet fullAccountRow(
  account: BankAccountRow,
  bankCode: string | null,
  fullAccountNumber: string,
)}
  <div class="mt-1 flex flex-nowrap items-center gap-x-1.5">
    {#if bankCode}
      <span class="shrink-0 text-caption text-subtle">銀行代碼 {bankCode}</span>
    {/if}
    <span
      class="shrink-0 select-all whitespace-nowrap text-sm font-semibold tabular-nums"
      >{fullAccountNumber}</span
    >
    <CopyAccountButton
      text={fullAccountNumber}
      label={`${depositAccountTitle(account)}帳號`}
    />
  </div>
{/snippet}

<div class="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
  {#if group.accounts.length}
    <section
      class="rounded-xl border border-border bg-card px-4 pt-4 pb-1 md:px-5"
    >
      <div class="flex items-center justify-between gap-3">
        <h3 class="text-sm font-semibold">
          銀行帳戶
          <span class="ml-1 text-caption font-normal text-subtle">
            {group.depositAccountCount} 個帳戶
          </span>
        </h3>
        <button
          type="button"
          aria-pressed={showAccountNumbers}
          onclick={() => (showAccountNumbers = !showAccountNumbers)}
          class="-my-2 min-h-10 shrink-0 cursor-pointer text-caption font-medium text-steel hover:text-steel/80"
          >{showAccountNumbers ? "只顯示末四碼" : "顯示完整帳號"}</button
        >
      </div>
      <div class="mt-2 divide-y divide-border">
        {#each depositGroups as members (members[0]!.id)}
          {@const account = members[0]!}
          {@const notice = balanceOnlyNotice(members)}
          {@const bankCode = showAccountNumbers
            ? depositBankCode(account)
            : null}
          {@const fullAccountNumber =
            showAccountNumbers && account.accountNumber
              ? account.accountNumber
              : null}
          <div
            class={members.length === 1
              ? "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 py-3.5"
              : "py-3"}
          >
            <div class="min-w-0">
              {#if fullAccountNumber}
                <p class="break-words text-sm font-semibold">
                  {depositAccountTitle(account)}
                </p>
                {#if members.length > 1}
                  {@render fullAccountRow(account, bankCode, fullAccountNumber)}
                {/if}
              {:else}
                <p class="break-words text-sm font-semibold tabular-nums">
                  {depositAccountLabel(account, showAccountNumbers)}
                </p>
                {#if showAccountNumbers && bankCode}
                  <p class="mt-1 text-caption text-subtle">
                    銀行代碼 {bankCode}
                  </p>
                {/if}
              {/if}
              {#if members.length > 1}
                {#if showAccountNumbers && !account.accountNumber}
                  <p class="mt-1 text-caption text-subtle">
                    尚未取得完整帳號，可在下方補填
                  </p>
                  {#if api}
                    <FillAccountNumber
                      {api}
                      accountId={account.id}
                      label={depositAccountTitle(account)}
                    />
                  {/if}
                {/if}
                {#if account.accountType === "time_deposit"}
                  <p class="mt-1 text-caption text-subtle">
                    開始計息日 {account.openedDate
                      ? formatDate(account.openedDate)
                      : "尚未取得"}
                    · 到期日 {account.maturityDate
                      ? formatDate(account.maturityDate)
                      : "尚未取得"}
                  </p>
                {/if}
                <p class="mt-1 text-caption text-subtle">
                  {depositGroupDetail(members)}
                </p>
                {#if notice}
                  <p class="mt-1 text-caption text-coral">{notice}</p>
                {/if}
                {@render ownerSelect(
                  members,
                  account.accountName ?? formatBankAccountName(account),
                )}
              {/if}
            </div>
            {#if members.length === 1}
              <p
                class={`text-right text-base font-medium tabular-nums ${account.trackedOnly ? "text-subtle" : "text-steel"}`}
              >
                {formatCurrency(account.balance ?? 0, account.currency)}
              </p>
              {#if fullAccountNumber}
                <div class="col-span-2 min-w-0">
                  {@render fullAccountRow(account, bankCode, fullAccountNumber)}
                </div>
              {/if}
              <div class="min-w-0">
                {#if showAccountNumbers && !account.accountNumber}
                  <p class="mt-1 text-caption text-subtle">
                    尚未取得完整帳號，可在下方補填
                  </p>
                  {#if api}
                    <FillAccountNumber
                      {api}
                      accountId={account.id}
                      label={depositAccountTitle(account)}
                    />
                  {/if}
                {/if}
                {#if account.accountType === "time_deposit"}
                  <p class="mt-1 text-caption text-subtle">
                    開始計息日 {account.openedDate
                      ? formatDate(account.openedDate)
                      : "尚未取得"}
                    · 到期日 {account.maturityDate
                      ? formatDate(account.maturityDate)
                      : "尚未取得"}
                  </p>
                {/if}
                <p class="mt-1 text-caption text-subtle">
                  {depositGroupDetail(members)}
                </p>
                {#if notice}
                  <p class="mt-1 text-caption text-coral">{notice}</p>
                {/if}
              </div>
              <div class="grid justify-items-end">
                {@render ownerSelect(
                  members,
                  account.accountName ?? formatBankAccountName(account),
                )}
              </div>
            {:else}
              <dl class="mt-2 grid gap-1.5 border-l border-ink/10 pl-3">
                {#each members as member (member.id)}
                  <div class="flex items-baseline justify-between gap-3">
                    <dt class="text-caption text-subtle">{member.currency}</dt>
                    <dd
                      class={`text-right text-sm font-medium tabular-nums ${member.balance ? "text-steel" : "text-subtle"}`}
                    >
                      {formatCurrency(member.balance ?? 0, member.currency)}
                    </dd>
                  </div>
                {/each}
              </dl>
            {/if}
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#if group.loans.length}
    <section
      class="rounded-xl border border-border bg-card px-4 pt-4 pb-1 md:px-5"
    >
      <div class="flex items-center justify-between gap-3">
        <h3 class="text-sm font-semibold">貸款帳戶</h3>
        <span class="text-caption text-subtle">{group.loans.length} 筆貸款</span
        >
      </div>
      <div class="mt-2 divide-y divide-border">
        {#each group.loans as loan (loan.id)}
          <div
            id={"loan-" + loan.id}
            tabindex="-1"
            class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3.5"
          >
            <div class="min-w-0">
              <p class="break-words text-sm font-semibold">
                {loan.accountName ?? "貸款帳戶"}
              </p>
              <p class="mt-1 text-caption text-subtle">
                {loanPaymentLabel(loan)}
              </p>
              <p class="mt-1 text-caption text-subtle">
                {loan.currency}{loan.asOfAt
                  ? ` · 更新 ${formatDate(loan.asOfAt)}`
                  : " · 尚未取得更新時間"}
              </p>
              {#if api}
                <PaymentAccountSelect {api} account={loan} {accounts} />
              {/if}
            </div>
            <div class="grid justify-items-end gap-2">
              <p
                class="text-right text-base font-medium tabular-nums text-coral"
              >
                {loan.balance == null
                  ? "剩餘貸款餘額未取得"
                  : formatCurrency(Math.abs(loan.balance), loan.currency)}
              </p>
              {@render ownerSelect([loan], loan.accountName ?? "貸款帳戶")}
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#if group.cards.length}
    <section
      class="rounded-xl border border-border bg-card px-4 pt-4 pb-1 md:px-5"
    >
      <div class="flex items-center justify-between gap-3">
        <h3 class="text-sm font-semibold">信用卡帳戶</h3>
        <span class="text-caption text-subtle">
          {group.cardAccountCount} 個帳戶
        </span>
      </div>
      <div class="mt-2 divide-y divide-border">
        {#each cardGroups as members (members[0]!.id)}
          {@const card = members[0]!}
          {#if members.length === 1}
            <div
              class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3.5"
            >
              <div class="min-w-0">
                <p class="break-words text-sm font-semibold">
                  {cardGroupName(members)}
                </p>
                <p class="mt-1 whitespace-pre-line text-caption text-subtle">
                  {cardPaymentLabel(card)}
                </p>
                {#if api}
                  <PaymentAccountSelect {api} account={card} {accounts} />
                {/if}
              </div>
              <div class="grid justify-items-end gap-2">
                <p
                  class="text-right text-base font-medium tabular-nums text-coral"
                >
                  {cardAmount(card)}
                </p>
                {@render ownerSelect(members, cardGroupName(members))}
              </div>
            </div>
          {:else}
            <!-- 同一信用卡帳戶的各幣別帳單：卡片資訊共用，繳款狀態與扣款帳戶依幣別分列。 -->
            <div class="py-3">
              <p class="break-words text-sm font-semibold">
                {cardGroupName(members)}
              </p>
              <div class="mt-2 grid gap-3 border-l border-ink/10 pl-3">
                {#each members as member (member.id)}
                  <div class="min-w-0">
                    <div class="flex items-baseline justify-between gap-3">
                      <span class="text-caption text-subtle"
                        >{member.currency}</span
                      >
                      <span
                        class="text-right text-sm font-medium tabular-nums text-coral"
                      >
                        {cardAmount(member)}
                      </span>
                    </div>
                    <p
                      class="mt-1 whitespace-pre-line text-caption text-subtle"
                    >
                      {cardPaymentLabel(member)}
                    </p>
                    {#if api}
                      <PaymentAccountSelect {api} account={member} {accounts} />
                    {/if}
                  </div>
                {/each}
              </div>
              {@render ownerSelect(members, cardGroupName(members))}
            </div>
          {/if}
        {/each}
      </div>
      <details id={"card-bills"} class="border-t border-ink/8 pt-1">
        <summary
          class="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-caption font-medium text-subtle"
        >
          查看信用卡帳單
          <span class="text-caption font-normal text-subtle">
            {institutionBills.length} 筆
          </span>
        </summary>
        <div class="divide-y divide-border">
          {#if billsPending}
            <p class="py-4 text-sm text-subtle">正在載入帳單。</p>
          {:else if billsError}
            <p class="py-4 text-sm text-coral">信用卡帳單暫時無法載入。</p>
          {:else if institutionBills.length === 0}
            <p class="py-4 text-sm text-subtle">尚無信用卡帳單。</p>
          {:else}
            {#each institutionBills as bill (bill.id)}
              <div
                id={"bill-" + bill.id}
                tabindex="-1"
                class="grid gap-1 py-3 sm:grid-cols-[1fr_auto] sm:gap-3"
              >
                <div>
                  <p class="text-sm font-semibold">{billAccountName(bill)}</p>
                  <p class="mt-1 text-caption text-subtle">
                    {bill.billingPeriod} · {bill.paymentDueDate
                      ? `期限 ${formatDate(bill.paymentDueDate)}`
                      : "期限未提供"} · {cardPayment(bill).status}
                  </p>
                </div>
                <p class="text-sm font-medium tabular-nums">
                  {bill.statementAmount == null
                    ? "—"
                    : formatCurrency(bill.statementAmount, bill.currency)}
                </p>
              </div>
            {/each}
          {/if}
        </div>
      </details>
    </section>
  {/if}
</div>
