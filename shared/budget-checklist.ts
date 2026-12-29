import type { BudgetCharge, BudgetEntry, BudgetPotMonth } from "./api/budget";
import { shiftBudgetMonth } from "./budget";
import { nextChargeDate } from "./budget-charges";

export interface ChecklistLine {
  name: string;
  /** 沒有固定日子的為 null。 */
  date: string | null;
  /** 扣了就是實際金額；不固定又還沒扣時為 null。 */
  amount: number | null;
  done: boolean;
  /** 實際扣款的日子；還沒扣時為 null。 */
  paidOn: string | null;
  /** 日子過了還沒看到這筆錢。 */
  late: boolean;
  next: boolean;
  /** 從別的帳戶扣（例如美國帳戶）；網站看不到，過了日子就當作扣了。 */
  outside: boolean;
  row: BudgetPotMonth;
}

export interface ChecklistBlock {
  title: string;
  /** 每個月存一點、等年繳時才扣的。 */
  saving: boolean;
  rows: BudgetPotMonth[];
  lines: ChecklistLine[];
  /** 這個月該扣的有幾筆、扣了幾筆。 */
  due: number;
  done: number;
  /** 已扣多少；存錢的項目是存了多少。 */
  current: number;
  /** 這個月總共要扣多少；有一筆金額不固定時為 null。 */
  total: number | null;
  /** total 裡從別的帳戶扣、不用這裡的錢的部分。 */
  outside: number;
  ready: number;
  /** 算在這一項、但不在時間表上的，例如手續費。 */
  extra: { count: number; amount: number };
}

const DAY = 86_400_000;
const daysApart = (a: string, b: string) =>
  Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/** 換成台幣；不固定，或是美金但沒有匯率時為 null。 */
const priceOf = (charge: BudgetCharge, usdRate: number | null) =>
  charge.amount == null
    ? null
    : charge.currency !== "USD"
      ? charge.amount
      : usdRate === null
        ? null
        : charge.amount * usdRate;

/**
 * 帳單上的名稱常常和訂閱名稱不同（Apple 代收的都叫 APPLE.COM/BILL），
 * 所以先比日期和金額，剩下的才比名稱。
 */
export function matchCharges(
  charges: BudgetCharge[],
  entries: BudgetEntry[],
  month: string,
  usdRate: number | null,
): Map<BudgetCharge, BudgetEntry> {
  const matched = new Map<BudgetCharge, BudgetEntry>();
  const left = new Set(entries.filter((entry) => entry.amount > 0));
  const due = charges
    .map((charge) => ({
      charge,
      date: nextChargeDate(charge, `${month}-01`),
      price: priceOf(charge, usdRate),
    }))
    .filter((row) => row.date.startsWith(month));
  const take = (
    row: (typeof due)[number],
    fits: (entry: BudgetEntry) => boolean,
  ) => {
    if (matched.has(row.charge)) return;
    const best = [...left]
      .filter((entry) => daysApart(entry.date, row.date) <= 10 && fits(entry))
      .sort((a, b) => daysApart(a.date, row.date) - daysApart(b.date, row.date))
      .at(0);
    if (!best) return;
    left.delete(best);
    matched.set(row.charge, best);
  };
  for (const row of due) {
    const { price } = row;
    if (price === null) continue;
    // 刷卡匯率每天不同，美金的誤差放寬一點。
    const margin = row.charge.currency === "USD" ? 0.08 : 0.03;
    take(
      row,
      (entry) => Math.abs(entry.amount - price) <= Math.max(1, price * margin),
    );
  }
  for (const row of due) {
    const words = row.charge.name
      .toLowerCase()
      .split(/[\s（）()+]+/)
      .filter((word) => word.length >= 4);
    take(row, (entry) =>
      words.some((word) => entry.title.toLowerCase().includes(word)),
    );
  }
  return matched;
}

/** 固定扣款的清單：扣了沒有、扣到哪裡、下一筆是什麼。 */
export function buildChecklist(
  pots: BudgetPotMonth[],
  {
    month,
    today,
    connected,
    usdRate,
  }: {
    month: string;
    today: string;
    /** 帳戶沒接上時，沒看到不代表還沒扣。 */
    connected: boolean;
    usdRate: number | null;
  },
): ChecklistBlock[] {
  const isPast = month < today.slice(0, 7);
  const from = today.startsWith(month) ? today : `${month}-01`;
  const isLate = (date: string | null, done: boolean) =>
    connected &&
    !done &&
    date !== null &&
    today.startsWith(month) &&
    date < today;

  const describe = (row: BudgetPotMonth): ChecklistBlock => {
    const { pot } = row;
    const saving = pot.bucket === "saving";
    const charges = pot.charges.filter((charge) => !charge.paidFrom);
    const outside = pot.charges
      .filter((charge) => charge.paidFrom)
      .map((charge) => ({
        charge,
        date: nextChargeDate(charge, `${month}-01`),
      }))
      .filter(({ date }) => date.startsWith(month))
      .map(({ charge, date }): ChecklistLine => ({
        name: charge.name,
        date,
        amount: priceOf(charge, usdRate),
        done: date < today,
        paidOn: date < today ? date : null,
        late: false,
        next: false,
        outside: true,
        row,
      }));
    const lines: ChecklistLine[] = [];
    let extra = { count: 0, amount: 0 };

    if (charges.length <= 1 && !saving) {
      // 只有一筆的項目，算在這一項的錢就是它。
      const [charge] = charges;
      const done = row.used > 0;
      const date = charge
        ? nextChargeDate(charge, `${month}-01`)
        : pot.dayOfMonth
          ? `${month}-${String(pot.dayOfMonth).padStart(2, "0")}`
          : null;
      const planned = (row.allocated ?? 0) + row.moved;
      const expected =
        (charge && priceOf(charge, usdRate)) ?? (planned > 0 ? planned : null);
      const onlyOutside =
        !charge && !done && pot.charges.length > 0 && planned <= 0;
      if (!onlyOutside && (done || !date || date.startsWith(month)))
        lines.push({
          name: charge?.name ?? pot.name,
          date,
          amount: done ? row.used : expected,
          done,
          paidOn: row.entries.find((entry) => entry.amount > 0)?.date ?? null,
          late: isLate(date, done),
          next: false,
          outside: false,
          row,
        });
    } else {
      const matched = matchCharges(charges, row.entries, month, usdRate);
      const paid = new Set(matched.values());
      const rest = row.entries.filter((entry) => !paid.has(entry));
      extra = {
        count: rest.length,
        amount: rest.reduce((sum, entry) => sum + entry.amount, 0),
      };
      const toLine = (charge: BudgetCharge, date: string, done: boolean) => ({
        name: charge.name,
        date,
        amount: done ? matched.get(charge)!.amount : priceOf(charge, usdRate),
        done,
        paidOn: done ? matched.get(charge)!.date : null,
        late: isLate(date, done),
        next: false,
        outside: false,
        row,
      });
      for (const charge of charges) {
        const date = nextChargeDate(charge, `${month}-01`);
        // 年繳的一次列出全部，看得到接下來要存哪一筆。
        if (saving || date.startsWith(month))
          lines.push(toLine(charge, date, matched.has(charge)));
      }
      if (!isPast && charges.length) {
        const upcoming = charges
          .map((charge) => {
            const date = nextChargeDate(charge, from);
            return {
              charge,
              date:
                matched.has(charge) && date.startsWith(month)
                  ? nextChargeDate(charge, `${shiftBudgetMonth(month, 1)}-01`)
                  : date,
            };
          })
          .sort((a, b) => a.date.localeCompare(b.date))[0]!;
        const listed = lines.find(
          (line) =>
            line.name === upcoming.charge.name && line.date === upcoming.date,
        );
        if (listed) listed.next = true;
        else
          lines.push({
            ...toLine(upcoming.charge, upcoming.date, false),
            next: true,
          });
      }
      lines.sort((a, b) => a.date!.localeCompare(b.date!));
    }
    return summarize(
      pot.name,
      saving,
      [row],
      [...lines, ...outside].sort((a, b) =>
        (a.date ?? "9").localeCompare(b.date ?? "9"),
      ),
      extra,
    );
  };

  const summarize = (
    title: string,
    saving: boolean,
    rows: BudgetPotMonth[],
    lines: ChecklistLine[],
    extra: ChecklistBlock["extra"],
  ): ChecklistBlock => {
    const due = lines.filter(
      (line) => line.date === null || line.date.startsWith(month) || line.done,
    );
    const done = due.filter((line) => line.done);
    return {
      title,
      saving,
      rows,
      lines,
      due: due.length,
      done: done.length,
      current: saving
        ? rows.reduce((sum, row) => sum + row.remaining, 0)
        : done.reduce((sum, line) => sum + (line.amount ?? 0), 0),
      total: saving
        ? (lines.find((line) => line.next)?.amount ?? null)
        : due.some((line) => line.amount === null)
          ? null
          : due.reduce((sum, line) => sum + line.amount!, 0),
      outside: due
        .filter((line) => line.outside)
        .reduce((sum, line) => sum + (line.amount ?? 0), 0),
      ready: rows.reduce((sum, row) => sum + row.ready, 0),
      extra,
    };
  };

  const blocks = pots
    .filter(
      ({ pot }) =>
        !pot.toLabel &&
        (pot.bucket === "fixed" ||
          (pot.bucket === "saving" && pot.categoryIds.length > 0)),
    )
    .map(describe)
    // 筆數多的排前面，每月存一點的放最後。
    .sort(
      (a, b) =>
        Number(a.saving) - Number(b.saving) || b.lines.length - a.lines.length,
    );
  const isSingle = (block: ChecklistBlock) =>
    !block.saving &&
    block.rows[0]!.pot.charges.filter((charge) => !charge.paidFrom).length <= 1;
  const singles = blocks.filter(isSingle);
  if (singles.length < 2) return blocks;
  // 房租、水電這種一個月一筆的合成一張清單，不用各占一塊。
  const lines = singles
    .flatMap((block) => block.lines)
    .sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
  const next = isPast
    ? undefined
    : lines.find(
        (line) => !line.done && !line.outside && line.date && line.date >= from,
      );
  if (next) next.next = true;
  return [
    summarize(
      "每月固定",
      false,
      singles.flatMap((block) => block.rows),
      lines,
      { count: 0, amount: 0 },
    ),
    ...blocks.filter((block) => !isSingle(block)),
  ];
}

/** 花費的種類；提款在帳單上是轉帳，直接寫提款比較看得懂。 */
export const spendingKind = (entry: BudgetEntry) =>
  /提款/.test(entry.title) ? "提款" : entry.category || "其他";
