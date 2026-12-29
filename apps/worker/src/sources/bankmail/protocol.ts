import { z } from "zod";
import type {
  BankAccount,
  BankBalanceSnapshot,
  BankTransaction,
  CreditCardBill,
} from "../financial-types";

const SCRIPT_URL =
  /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;

/** 使用者自己的 Apps Script 網址與連線碼，都由 Worker 加密保存。 */
export const bankmailConfigSchema = z.object({
  scriptUrl: z.string().trim().max(300).optional(),
  scriptKey: z.string().trim().max(128).optional(),
});

export type BankmailConfig = z.infer<typeof bankmailConfigSchema>;

export function parseBankmailConfig(config: unknown): BankmailConfig {
  return bankmailConfigSchema.parse(config);
}

/** 需要使用者修正 Apps Script 網址、連線碼或授權。 */
export class BankmailSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BankmailSetupError";
  }
}

/** 只允許 Google Apps Script 的正式部署網址，避免把連線碼送到其他地方。 */
export const isBankmailScriptUrl = (value: string) => SCRIPT_URL.test(value);

export const bankMailMessageSchema = z.object({
  id: z.string().min(1).max(64),
  date: z.iso.datetime(),
  from: z.string().max(320),
  subject: z.string().max(998),
  body: z.string().max(20_000),
});

export type BankMailMessage = z.infer<typeof bankMailMessageSchema>;

type Without<T> = Omit<T, "id" | "connectorId">;

export interface BankMailData {
  accounts: Without<BankAccount>[];
  snapshots: Without<BankBalanceSnapshot>[];
  transactions: Without<BankTransaction>[];
  bills: Without<CreditCardBill>[];
  /** 有金額但看不懂格式的信，只記數量，不猜測內容。 */
  unrecognized: number;
}

interface Mail {
  id: string;
  sentAt: Date;
  bank: "chase" | "mtb";
  subject: string;
  lines: string[];
  last4: string | null;
  accountText: string;
}

const CURRENCY = "USD";
const BANK_NAMES = { chase: "Chase", mtb: "M&T Bank" } as const;
const CARD = /credit card|\bvisa\b|mastercard/i;
const FOOTER = /^about this message/i;

/** 移除表格符號、連結與頁尾，讓不同的純文字轉換結果都能用同一套規則讀取。 */
function readMail(message: BankMailMessage): Mail | null {
  const bank = /[@.]chase\.com>?\s*$/i.test(message.from)
    ? "chase"
    : /[@.]mtb\.com>?\s*$/i.test(message.from)
      ? "mtb"
      : null;
  if (!bank) return null;
  const all = message.body
    .replace(/\]\(https?:[^)]*\)/g, "]")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[|*#[\]<>]/g, " ")
    .replace(/\p{Default_Ignorable_Code_Point}/gu, " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/[\s\u00a0]+/g, " ").trim())
    .filter(Boolean);
  const footer = all.findIndex((line) => FOOTER.test(line));
  const lines = footer < 0 ? all : all.slice(0, footer);
  const accountText =
    field(lines, "account(?: ending in)?") ??
    lines.find((line) => /\.\.\.\s?\d{4}|x{3,}\d{4}/i.test(line)) ??
    "";
  return {
    id: message.id,
    sentAt: new Date(message.date),
    bank,
    subject: message.subject.replace(/[\s\u00a0]+/g, " ").trim(),
    lines,
    accountText,
    last4: accountText.match(/(?:\.\.\.\s?|x{3,})(\d{4})\b/i)?.[1] ?? null,
  };
}

/** 讀取「標籤 值」或標籤與值分成兩行的欄位。 */
function field(lines: string[], label: string) {
  const pattern = new RegExp(`^${label}\\s*:?(?:\\s+(.*))?$`, "i");
  for (const [index, line] of lines.entries()) {
    const match = line.match(pattern);
    if (match) return match[1]?.trim() || lines[index + 1];
  }
  return undefined;
}

function dollars(value: string | undefined) {
  const match = value?.match(/(-)?\s?\$\s?(-)?([\d,]+(?:\.\d{1,2})?)/);
  if (!match) return undefined;
  const amount = Number(match[3]!.replaceAll(",", ""));
  return match[1] || match[2] ? -amount : amount;
}

const MONTHS = "janfebmaraprmayjunjulaugsepoctnovdec";

/** `Dec 25, 2026` 或 `12/25/2026` 轉為 `YYYY-MM-DD`。 */
function dateKey(value: string | undefined) {
  const named = value?.match(/([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/);
  if (named) {
    const month = MONTHS.indexOf(named[1]!.toLowerCase());
    if (month >= 0 && month % 3 === 0)
      return `${named[3]}-${String(month / 3 + 1).padStart(2, "0")}-${named[2]!.padStart(2, "0")}`;
  }
  const slashed = value?.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return slashed
    ? `${slashed[3]}-${slashed[1]!.padStart(2, "0")}-${slashed[2]!.padStart(2, "0")}`
    : undefined;
}

const easternDate = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(
    date,
  );

export function parseBankMails(
  messages: BankMailMessage[],
  now: Date,
): BankMailData {
  const today = easternDate(now);
  const mails = messages
    .map(readMail)
    .filter((mail) => mail !== null)
    .sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime());
  const data: BankMailData = {
    accounts: [],
    snapshots: [],
    transactions: [],
    bills: [],
    unrecognized: 0,
  };
  const accounts = new Map<string, { id: string; card: boolean }>();
  const keyOf = (mail: Mail) => `${mail.bank}:${mail.last4}`;
  for (const card of [true, false])
    for (const mail of mails) {
      if (!mail.last4 || accounts.has(keyOf(mail))) continue;
      if (card !== CARD.test(mail.accountText)) continue;
      const id = `${card ? "card" : "bank"}:bankmail:${mail.bank}:${mail.last4}`;
      accounts.set(keyOf(mail), { id, card });
      data.accounts.push({
        sourceId: id,
        institutionName: BANK_NAMES[mail.bank],
        accountName: `${BANK_NAMES[mail.bank]} ${card ? "信用卡" : "存款"} ${mail.last4}`,
        accountType: card ? "credit" : "checking",
        currency: CURRENCY,
      });
    }

  const statements = new Map<string, { sentAt: Date; bill: Bill }>();
  const balances = new Map<string, Without<BankBalanceSnapshot>>();

  for (const mail of mails) {
    const { subject, lines } = mail;
    // Zelle 等通知沒有寫帳號；該銀行只有一個存款帳戶時才能確定。
    const deposits = [...accounts].filter(
      ([key, account]) => key.startsWith(`${mail.bank}:`) && !account.card,
    );
    const account = mail.last4
      ? accounts.get(keyOf(mail))
      : deposits.length === 1
        ? deposits[0]![1]
        : undefined;
    const add = (
      amount: number,
      description: string,
      date = easternDate(mail.sentAt),
    ) => {
      data.transactions.push({
        accountId: account!.id,
        sourceId: `bankmail:${mail.id}`,
        postedDate: date,
        authorizedAt: date,
        amount,
        currency: CURRENCY,
        description,
        status: "posted",
      });
    };
    const amount = dollars(field(lines, "amount")) ?? dollars(subject);
    const merchant =
      field(lines, "(?:merchant|description)") ??
      subject.match(/transaction with (.+?)\.?$/i)?.[1];
    const day = dateKey(field(lines, "(?:date|made on|posted on|sent on)"));

    const statementBalance = dollars(field(lines, "statement balance"));
    if (account?.card && /statement is available/i.test(subject)) {
      if (statementBalance === undefined) data.unrecognized += 1;
      else
        statements.set(account.id, {
          sentAt: mail.sentAt,
          bill: {
            accountId: account.id,
            sourceId: `${account.id}:bill:${easternDate(mail.sentAt).slice(0, 7)}`,
            billingPeriod: easternDate(mail.sentAt).slice(0, 7),
            statementAmount: statementBalance,
            minimumPayment: dollars(field(lines, "minimum payment due")),
            paymentDueDate: dateKey(field(lines, "due date")),
            statementClosingDate: easternDate(mail.sentAt),
            currency: CURRENCY,
          },
        });
      const latest = statements.get(account.id);
      if (latest && latest.sentAt === mail.sentAt) data.bills.push(latest.bill);
      continue;
    }
    if (/statement (?:is )?(?:now )?available/i.test(subject)) continue;

    if (account?.card) {
      const automatic = dollars(field(lines, "automatic payment amount"));
      if (automatic !== undefined || /payment is scheduled/i.test(subject)) {
        const paid = automatic ?? amount;
        const paidOn = dateKey(
          field(lines, automatic !== undefined ? "due date" : "effective date"),
        );
        if (!paid || !paidOn) data.unrecognized += 1;
        // 還沒到扣款日不算已繳。
        // 同一筆扣款可能提醒多次，只記一次。
        else if (
          paidOn <= today &&
          !data.transactions.some(
            (row) =>
              row.accountId === account.id &&
              row.postedDate === paidOn &&
              row.amount === paid,
          )
        )
          add(paid, "信用卡繳款入帳", paidOn);
        continue;
      }
      if (amount && /credit pending|refund|\bcredit\b.*posted/i.test(subject)) {
        add(amount, merchant ?? "退款", day);
        continue;
      }
      if (amount && merchant && /transaction with|you made/i.test(subject)) {
        add(-amount, merchant, day);
        continue;
      }
    } else if (account) {
      const zelle = lines
        .map((line) => line.match(/^(.+?) sent you money/i)?.[1])
        .find(Boolean);
      if (amount && zelle) {
        const memo = field(lines, "memo");
        const name = zelle.replace(/^.*zelle\W*payment\s*/i, "").trim();
        add(
          amount,
          ["Zelle", name, memo && !/registered with/i.test(memo) ? memo : ""]
            .filter(Boolean)
            .join(" "),
          day,
        );
        continue;
      }
      const balance = dollars(
        field(lines, "(?:available |current |account |end of day )?balance"),
      );
      if (balance !== undefined) {
        balances.set(account.id, {
          accountId: account.id,
          sourceId: `${account.id}:${easternDate(mail.sentAt)}`,
          balance,
          currency: CURRENCY,
          asOfAt: mail.sentAt.toISOString(),
        });
        continue;
      }
      if (amount && /direct deposit|deposit (?:has )?posted/i.test(subject)) {
        add(amount, merchant ?? "存入", day);
        continue;
      }
      if (
        amount &&
        /debit card transaction|atm withdrawal|bill payment/i.test(subject)
      ) {
        add(
          -amount,
          merchant ?? (/atm/i.test(subject) ? "ATM 提款" : "扣款"),
          day,
        );
        continue;
      }
    }
    // 一般公告沒有金額，不需要提醒。
    if (amount) data.unrecognized += 1;
  }

  for (const [accountId, { sentAt, bill }] of statements) {
    const closing = easternDate(sentAt);
    const later = data.transactions.filter(
      (row) => row.accountId === accountId && row.postedDate! >= closing,
    );
    const payments = later
      .filter((row) => row.amount > 0)
      .reduce((sum, row) => sum + row.amount, 0);
    bill.isPaid = payments + 0.005 >= (bill.statementAmount ?? 0);
    // 通知信沒有目前欠款，以最近一期帳單加上之後的消費、扣掉繳款推算。
    const balance =
      later.reduce((sum, row) => sum + row.amount, 0) -
      (bill.statementAmount ?? 0);
    balances.set(accountId, {
      accountId,
      sourceId: `${accountId}:${today}`,
      balance: Math.round(balance * 100) / 100 || 0,
      statementBalance: bill.statementAmount,
      paymentDueDate: bill.paymentDueDate,
      statementClosingDate: bill.statementClosingDate,
      currency: CURRENCY,
      asOfAt: now.toISOString(),
    });
  }
  data.snapshots = [...balances.values()];
  return data;
}

type Bill = Without<CreditCardBill>;
