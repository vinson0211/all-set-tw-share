/** 預算與資產分頁的識別碼。全新安裝只有 `me`。 */
export type BudgetOwner = string;
export const DEFAULT_BUDGET_OWNER = "me";
export const BUDGET_OWNER_KINDS = ["personal", "shared"] as const;
export type BudgetOwnerKind = (typeof BUDGET_OWNER_KINDS)[number];

/** 使用者自己建立的分頁。 */
export interface BudgetOwnerTab {
  id: BudgetOwner;
  name: string;
  /** personal 是一般分頁；shared 接收其他分頁轉進來的錢。 */
  kind: BudgetOwnerKind;
  sortOrder: number;
}

export const DEFAULT_BUDGET_OWNERS: BudgetOwnerTab[] = [
  { id: DEFAULT_BUDGET_OWNER, name: "我的", kind: "personal", sortOrder: 0 },
];

/**
 * 項目的種類。income 是錢的來源；fixed 固定支出、saving 投資存錢、
 * family 轉給家庭、daily 日常花費都從 income 分配出去。
 */
export const BUDGET_BUCKETS = [
  "income",
  "fixed",
  "saving",
  "family",
  "daily",
] as const;
export type BudgetBucket = (typeof BUDGET_BUCKETS)[number];

export const BUDGET_ACCESS_LEVELS = ["none", "view", "edit"] as const;
export type BudgetAccess = (typeof BUDGET_ACCESS_LEVELS)[number];

export const BUDGET_CHARGE_INTERVALS = [1, 2, 3, 6, 12] as const;

/** 項目裡固定會扣的一筆，用來顯示下一筆是誰、哪天扣。 */
export interface BudgetCharge {
  name: string;
  /** 任何一次已知的扣款日 YYYY-MM-DD，其餘日期由週期推算。 */
  date: string;
  everyMonths: (typeof BUDGET_CHARGE_INTERVALS)[number];
  /** 每次扣多少；不固定或還沒填時沒有值。 */
  amount?: number | null;
  /** amount 的幣別，沒有值時是台幣。 */
  currency?: "TWD" | "USD";
  /** 不是從這個項目的錢扣時，實際付款的帳戶名稱，例如 Chase。 */
  paidFrom: string | null;
  /** 透過誰、刷哪張卡，例如「Apple，玉山 1234」。 */
  payment?: string | null;
  /** 刷卡時會另外加收國外交易手續費。 */
  foreignFee?: boolean;
}

/** 國外交易手續費的比例，台灣的信用卡多半是 1.5%。 */
export const FOREIGN_FEE_RATE = 0.015;

export interface BudgetPotInput {
  owner: BudgetOwner;
  bucket: BudgetBucket;
  name: string;
  /** 錢放在哪個帳戶；收入則是進到哪個帳戶。 */
  accountId: string | null;
  /** 發薪後轉到哪個自己的帳戶。 */
  toAccountId: string | null;
  /** 轉給不在系統裡的對象時的名稱。 */
  toLabel: string | null;
  /** 每月固定扣款或入帳的日子。 */
  dayOfMonth: number | null;
  /** 投資存錢的目標金額。 */
  target: number | null;
  /** 這些交易分類算在這一項。 */
  categoryIds: string[];
  /** 交易文字含有任一關鍵字就算在這一項，優先於分類。 */
  keywords: string[];
  /** 訂閱等固定扣款的時間表。 */
  charges: BudgetCharge[];
}

export interface BudgetPot extends BudgetPotInput {
  id: string;
  sortOrder: number;
}

export interface BudgetSettings {
  /** 剩下的比例低於此值時警示；0 表示只在用完時警示。 */
  warnPercent: number;
  /** 警示是否也傳到手機。 */
  push: boolean;
  /** 花超過又沒調撥時：carry 從下個月同一項扣，reset 不影響下個月。 */
  overspend: "carry" | "reset";
  /** 另一位使用者登入用的 email；未設定時只有自己使用。 */
  partnerEmail: string | null;
  /** 另一位使用者自己的分頁；未指定時沒有另一位登入者。 */
  partnerOwnerId: BudgetOwner | null;
  /** 各分頁的讀寫權限。 */
  access: Record<BudgetOwner, BudgetAccess>;
  /** 另一位使用者能不能看總覽、資產、活動等其他頁面。 */
  partnerOtherPages: "none" | "view";
}

export type BudgetSettingsInput = Partial<BudgetSettings>;

export interface BudgetAccount {
  id: string;
  name: string;
  accountType: string | null;
  /** 信用卡的負數是還沒繳的，正數是多繳的。 */
  balance: number | null;
  /** 信用卡的繳款期限。 */
  paymentDueDate: string | null;
  currency: string;
  owner: BudgetOwner | null;
  purpose: string | null;
}

export interface BudgetAccountInput {
  accountId: string;
  owner: BudgetOwner | null;
  purpose: string | null;
}

/** 算進預算的一筆交易；amount 是支出金額，退款為負數，收入項目則是入帳金額。 */
/** 沒有接上網站的卡，自己填的這期帳單。 */
export interface BudgetCardBill {
  amount: number;
  currency: "TWD" | "USD";
  /** 繳款期限 YYYY-MM-DD；過了就不再顯示。 */
  dueDate: string;
}

export interface BudgetCardInput {
  owner: BudgetOwner;
  name: string;
  /** 接上網站的信用卡帳戶；同一家銀行的卡共用一個帳戶。 */
  accountId: string | null;
  last4: string | null;
  bill: BudgetCardBill | null;
  /** 沒有放圖片時的底色 #rrggbb；null 使用預設底色。 */
  color: string | null;
  /** 卡面圖片的 data URL；沒有這個欄位時沿用原圖，null 是移除。 */
  image?: string | null;
}

export interface BudgetCard extends Omit<BudgetCardInput, "image"> {
  id: string;
  /** 圖片的版本，用在 `GET /api/budget/cards/:id/image`；沒有圖片時為 null。 */
  imageVersion: string | null;
}

export interface BudgetEntry {
  id: string;
  date: string;
  title: string;
  /** 從哪個帳戶或信用卡付的；沒有對應帳戶時為 null。 */
  accountId: string | null;
  /** 同一個信用卡帳戶有好幾張卡時，是哪一張。 */
  cardLast4: string | null;
  accountName: string;
  amount: number;
  /** 轉出到其他帳戶或別人，不是消費。 */
  transfer: boolean;
  /** 交易分類的名稱。 */
  category: string;
  /** 建議用來辨認同類交易的文字。 */
  keyword: string;
}

export interface BudgetPotMonth {
  pot: BudgetPot;
  /** 這個月分配的金額；尚未分配時為 null。 */
  allocated: number | null;
  /** 上個月留下的，花超過時可能是負數。 */
  carried: number;
  /** 調撥的淨額；轉給家庭的項目包含為了調撥到家庭而多轉的錢。 */
  moved: number;
  /** 這個月可以用的：分配＋上月留下＋調撥。 */
  ready: number;
  /** 已花掉、已扣款或已入帳（收入）的金額。 */
  used: number;
  /** 已從發薪帳戶轉到目的地的金額。 */
  transferred: number;
  remaining: number;
  /** 連續花超過的月數，含這個月。 */
  overspentStreak: number;
  /** 最近（最多 3 個月）的每月平均；沒有紀錄時為 null。 */
  average: number | null;
  /** 上個月的分配與花費，供回顧與沿用。 */
  previous: { allocated: number | null; ready: number; used: number };
  entries: BudgetEntry[];
}

export interface BudgetMove {
  id: string;
  month: string;
  fromPotId: string | null;
  /** 從這個分頁還沒分配的錢移出；與 fromPotId 恰好有一個有值。 */
  fromOwner: BudgetOwner | null;
  toPotId: string;
  amount: number;
}

export interface BudgetOwnerMonth {
  owner: BudgetOwner;
  /** personal 是一般分頁；shared 接收其他分頁轉進來的錢。 */
  kind: BudgetOwnerKind;
  access: BudgetAccess;
  /**
   * 看不看得到這個人這個月的錢：帳戶沒接上，或那個月還沒有任何紀錄時為 false。
   * 這時沒看到花費不代表沒有花。
   */
  visible: boolean;
  /** 這個月是否已經分配。 */
  planned: boolean;
  pots: BudgetPotMonth[];
  income: {
    /** 預計收入；家庭是我和老婆預計放進來的合計。 */
    expected: number;
    received: number;
    /** 沒有對應項目的其他收入，例如利息。 */
    other: number;
  };
  /** 家庭的錢是誰放的；其他分頁為空陣列。 */
  contributions: {
    owner: BudgetOwner;
    planned: number;
    /** 已經放進家庭的錢，不含等著還的代付。 */
    transferred: number;
    /** 其中用自己的帳戶直接付家庭花費、不用還的部分。 */
    direct: number;
    /** 先幫家庭付、還沒轉回來的。 */
    advanced: number;
    /** 對方有接上帳戶，才看得到實際轉帳；否則以預計金額計算。 */
    connected: boolean;
  }[];
  /**
   * 用自己的帳戶先幫家庭付、還沒轉回來的錢，從第一次分配的月份累計。
   * 個人分頁是家庭要還他的，家庭分頁是要還給大家的合計。
   */
  advanced: number;
  /** 之前月份留到這個月、還沒分配的錢。 */
  unassignedBefore: number;
  /** 還沒分配的錢；負數表示分配超過收入。 */
  unassigned: number;
  dailyReady: number;
  dailyUsed: number;
  /** 日常還能花；已扣掉還沒歸類的消費。 */
  dailyLeft: number;
  /** 還沒歸到任何項目的支出與轉出。 */
  unsorted: BudgetEntry[];
  unsortedSpend: number;
  /** 還沒確認是不是收入的轉入。 */
  unsortedIncome: BudgetEntry[];
}

/** `GET /api/budget?month=YYYY-MM` */
export interface BudgetResponse {
  month: string;
  today: string;
  viewer: "owner" | "partner";
  settings: BudgetSettings;
  accounts: BudgetAccount[];
  cards: BudgetCard[];
  moves: BudgetMove[];
  /** 沒有權限看的分頁為 null。 */
  owners: Record<BudgetOwner, BudgetOwnerMonth | null>;
  /** 目前的分頁，依顯示順序。 */
  tabs: BudgetOwnerTab[];
}

/** `PUT /api/budget/plan` */
export interface BudgetPlanInput {
  month: string;
  amounts: { potId: string; amount: number }[];
}

/** `POST /api/budget/moves` */
export interface BudgetMoveInput {
  month: string;
  fromPotId: string | null;
  fromOwner: BudgetOwner | null;
  toPotId: string;
  amount: number;
}

/** `PUT /api/budget/assignments` */
export interface BudgetAssignmentInput {
  transactionId: string;
  /** auto 交回規則判斷，ignore 不算進預算。 */
  target: { potId: string } | "auto" | "ignore";
  /** 以後含有這段文字的交易也歸到同一項。 */
  keyword?: string;
}

/** `GET /api/runtime` */
export interface RuntimeResponse {
  demoMode: boolean;
  /** 登入者只能使用預算頁。 */
  budgetOnly: boolean;
}
