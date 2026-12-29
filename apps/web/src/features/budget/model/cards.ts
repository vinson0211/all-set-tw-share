import {
  type BudgetAccount,
  type BudgetCard,
  type BudgetCardBill,
  type BudgetEntry,
  type BudgetOwner,
  type BudgetResponse,
  upcomingCharges,
  type UpcomingCharge,
} from "@taiwan-fin-hub/shared";

export interface CardCharge {
  entry: BudgetEntry;
  /** 算在哪一項，例如雜支、訂閱。 */
  place: string;
}

export interface CardView {
  id: string;
  name: string;
  last4: string | null;
  /** 找得到銀行標誌的名稱。 */
  institution: string;
  /** 有接上網站，看得到刷了什麼。 */
  linked: boolean;
  charges: CardCharge[];
  spent: number;
  /** 銀行沒有自動同步的卡，列出固定扣款的下一筆。 */
  next: UpcomingCharge | null;
  /** 自己建立的卡才能編輯；沒建立時由接上的帳戶自動列出。 */
  card: BudgetCard | null;
}

export interface CardBill {
  id: string;
  label: string;
  /** 正數是還沒繳的，負數是多繳的。 */
  amount: number;
  currency: string;
  dueDate: string | null;
}

/** 這個月每一筆刷卡，和它算在哪一項。 */
function chargesOf(budget: BudgetResponse, accountId: string): CardCharge[] {
  const charges = new Map<string, CardCharge>();
  for (const data of Object.values(budget.owners)) {
    if (!data) continue;
    for (const row of data.pots)
      for (const entry of row.entries) {
        if (entry.accountId !== accountId) continue;
        // 先幫家庭付的在兩個分頁都有，寫實際花在哪一項。
        if (charges.has(entry.id) && row.pot.bucket === "family") continue;
        charges.set(entry.id, { entry, place: row.pot.name });
      }
    for (const entry of data.unsorted)
      if (entry.accountId === accountId)
        charges.set(entry.id, { entry, place: "還沒歸類" });
  }
  return [...charges.values()].sort((a, b) =>
    b.entry.date.localeCompare(a.entry.date),
  );
}

/** 只有明細、沒有餘額的帳戶是另外匯入的，帳單仍用自己填的。 */
const isSynced = (account: BudgetAccount | undefined) =>
  account?.balance != null;

const institutionOf = (account: BudgetAccount) =>
  account.name.replace(/\s*信用卡$/, "");

export function buildCards(
  budget: BudgetResponse,
  owner: BudgetOwner,
): { cards: CardView[]; bills: CardBill[] } {
  const isCurrent = budget.today.startsWith(budget.month);
  const from = isCurrent ? budget.today : `${budget.month}-01`;
  const saved = budget.cards.filter((card) => card.owner === owner);
  const accounts = budget.accounts.filter(
    (account) => account.owner === owner && account.accountType === "credit",
  );
  const recurring = (budget.owners[owner]?.pots ?? []).flatMap(
    (row) => row.pot.charges,
  );
  /** 用這張卡扣的固定扣款；`payment` 是接上之後記的扣款方式。 */
  const paidWith = (name: string) =>
    recurring.filter((charge) => {
      const source = charge.paidFrom ?? charge.payment;
      return !!source && name.includes(source);
    });

  const view = (
    card: BudgetCard | null,
    account: BudgetAccount | undefined,
  ): CardView => {
    const siblings = saved.filter((row) => row.accountId === account?.id);
    // 對不到末四碼的，列在還沒填末四碼的那張；都填了就列在第一張。
    const fallback = siblings.find((row) => !row.last4) ?? siblings[0];
    const charges = account
      ? chargesOf(budget, account.id).filter(
          ({ entry }) =>
            siblings.length <= 1 ||
            entry.cardLast4 === card?.last4 ||
            (card === fallback &&
              !siblings.some((row) => row.last4 === entry.cardLast4)),
        )
      : [];
    return {
      id: card?.id ?? account!.id,
      name: card?.name ?? account!.name,
      last4: card?.last4 ?? null,
      institution: account ? institutionOf(account) : card!.name,
      linked: !!account,
      charges,
      spent: charges.reduce((sum, row) => sum + row.entry.amount, 0),
      next:
        !card || isSynced(account) || budget.month < budget.today.slice(0, 7)
          ? null
          : (upcomingCharges(paidWith(card.name), from)[0] ?? null),
      card,
    };
  };

  const cards = [
    ...saved.map((card) =>
      view(
        card,
        accounts.find((account) => account.id === card.accountId),
      ),
    ),
    ...accounts
      .filter((account) => !saved.some((card) => card.accountId === account.id))
      .map((account) => view(null, account)),
  ];

  // 餘額是現在的，只在看這個月時才對得上。
  const bills: CardBill[] = !isCurrent
    ? []
    : [
        ...accounts
          .filter((account) => Math.round(account.balance ?? 0) !== 0)
          .map((account) => {
            const names = saved.filter((card) => card.accountId === account.id);
            return {
              id: account.id,
              label:
                names.length > 1
                  ? `${institutionOf(account)}，${names.length} 張合併`
                  : (names[0]?.name ?? account.name),
              amount: -account.balance!,
              currency: account.currency,
              dueDate: account.balance! < 0 ? account.paymentDueDate : null,
            };
          }),
        ...saved.flatMap((card) => {
          const bill: BudgetCardBill | null = card.bill;
          const account = accounts.find((row) => row.id === card.accountId);
          return bill && !isSynced(account) && bill.dueDate >= budget.today
            ? [{ id: card.id, label: card.name, ...bill }]
            : [];
        }),
      ];
  return { cards, bills };
}
