import type { InvestmentPerformance } from "../investments";
import type { BudgetOwner } from "./budget";

/** 手機小工具的一張預算圖；金額一律為台幣。 */
export interface WidgetBudget {
  /** 還能花；沒有預算可以比較時為 null，改看 spent。負數是花超過。 */
  left: number | null;
  ready: number;
  spent: number;
  /** 含今天，平均一天還能花多少；已花超過時為 0。 */
  perDay: number | null;
  /** 剩下不到提醒的比例。 */
  low: boolean;
  /** 這個月沒有分配，拿哪個月的金額來比；有分配時為 null。 */
  referenceMonth: string | null;
  /** 花最多的幾種，或每個籃子。left 為 null 時只有花了多少。 */
  rows: { name: string; spent: number; left: number | null; ready: number }[];
}

export interface WidgetUpcoming {
  name: string;
  /** YYYY-MM-DD */
  date: string;
  /** 金額不固定時為 null。 */
  amount: number | null;
  owner: BudgetOwner;
  kind: "charge" | "transfer" | "card";
  /** 日子過了還沒看到這筆錢。 */
  late: boolean;
}

export interface WidgetActivity {
  date: string;
  title: string;
  account: string;
  category: string;
  /** 支出為負數。 */
  amount: number;
}

/** 自己的證券投資；不含總市值，小工具在主畫面上誰都看得到。 */
export interface WidgetInvestments {
  /** 庫存的日期，YYYY-MM-DD。 */
  asOf: string;
  /** 盤中股價的時間與當天漲跌；只有收盤價時為 null。 */
  day: { quotedAt: string; change: number } | null;
  performance: Omit<InvestmentPerformance, "cost"> | null;
  /** 有成本的持股，占比大的在前。 */
  holdings: {
    name: string;
    pnl: number;
    percent: number;
    estimated: boolean;
  }[];
}

export interface WidgetResponse {
  /** YYYY-MM-DD */
  today: string;
  /** 含今天，這個月還有幾天。 */
  daysLeft: number;
  /** 任一來源最近一次同步成功的時間；還沒同步過時為 null。 */
  syncedAt: string | null;
  /** 沒有指定分頁時顯示這一個，也就是使用者自己的預算。 */
  defaultOwner: BudgetOwner;
  /** 看得到的分頁。只有一個時，小工具不顯示分頁名稱。 */
  tabs: { id: BudgetOwner; name: string }[];
  /** 以分頁識別碼為鍵。 */
  budgets: Record<BudgetOwner, WidgetBudget | null>;
  upcoming: WidgetUpcoming[];
  spending: { today: number; month: number };
  activity: WidgetActivity[];
  /** 沒有持股時為 null。 */
  investments: WidgetInvestments | null;
}
