/**
 * 把銀行明細上的行話改成看得懂的說法，只用在顯示；分類、配對與預算仍用銀行的原文。
 */

/** 明細裡以「代碼-****末四碼」表示對方帳戶，改寫成銀行名稱加末四碼。 */
const BANKS: Readonly<Record<string, string>> = {
  "004": "台銀",
  "005": "土銀",
  "006": "合庫",
  "007": "一銀",
  "008": "華南",
  "009": "彰銀",
  "011": "上海",
  "012": "富邦",
  "013": "國泰",
  "016": "高銀",
  "017": "兆豐",
  "048": "王道",
  "050": "台企銀",
  "052": "渣打",
  "053": "台中銀",
  "054": "京城",
  "081": "匯豐",
  "103": "新光",
  "108": "陽信",
  "118": "板信",
  "700": "郵局",
  "803": "聯邦",
  "805": "遠東",
  "806": "元大",
  "807": "永豐",
  "808": "玉山",
  "809": "凱基",
  "810": "星展",
  "812": "台新",
  "816": "安泰",
  "822": "中信",
  "823": "將來",
  "824": "LINE Bank",
  "826": "樂天",
};

/** 「通路 · 內容」的通路；null 表示內容本身就說得清楚。 */
const CHANNELS: Readonly<Record<string, string | null>> = {
  CD轉入: "轉帳收入",
  CD轉出: "轉帳支出",
  CD轉沖: "轉帳退回",
  CD存款: "ATM 存款",
  轉帳存入: "轉帳收入",
  轉帳支取: "轉帳支出",
  媒體轉入: null,
  媒體轉出: null,
  媒體轉帳: null,
  現金跨行提款: "跨行提款",
  現金自行提款: "提款",
  繳費轉出: "繳費",
  票據存入: "支票存入",
  存入: null,
};

/** 整個名稱就是行話；同一個詞進出意思不同時，依金額正負分開。 */
const WHOLE: Readonly<
  Record<string, string | [income: string, expense: string]>
> = {
  ATM跨行轉: ["轉帳收入", "轉帳支出"],
  跨行轉帳: ["轉帳收入", "轉帳支出"],
  跨行轉入: "轉帳收入",
  跨行匯入: "匯款收入",
  匯款入戶: "匯款收入",
  行銀非約跨轉: "轉帳支出",
  網路非約轉帳: "轉帳支出",
  行動跨行: ["轉帳收入", "轉帳支出"],
  網路跨行: ["轉帳收入", "轉帳支出"],
  網路手續: "轉帳手續費",
  交換轉帳: ["自動入帳", "自動扣款"],
  託收本交: "支票存入",
  證交款: ["賣股票入帳", "買股票扣款"],
  證交款存入: "賣股票入帳",
  證交款扣款: "買股票扣款",
  證券交割款: ["賣股票入帳", "買股票扣款"],
  "申購款-申扣": "股票申購扣款",
  "申購款-申退": "股票申購退款",
  TWD網結購: "買外幣",
  卡費換匯: "換外幣繳卡費",
  網路繳信用卡: "繳信用卡",
  金融卡提款: "提款",
  存款息: "存款利息",
  利息存入: "存款利息",
  利息: "存款利息",
};

const describe = (entry: string | [string, string], amount: number) =>
  typeof entry === "string" ? entry : entry[amount < 0 ? 1 : 0];

const accounts = (text: string) =>
  text.replace(/(\d{3})-\*{2,}(\d{4})/g, (original, code: string, last4) =>
    BANKS[code] ? `${BANKS[code]} ${last4}` : original,
  );

export function plainTransactionName(name: string, amount = 0) {
  const text = name.normalize("NFKC").replace(/\s+/g, " ").trim();
  const split = text.indexOf(" · ");
  const head = split < 0 ? text : text.slice(0, split);
  const channel = CHANNELS[head];
  if (split >= 0 && channel !== undefined) {
    const detail = accounts(
      text
        .slice(split + 3)
        .replace(/^(?:ATM\/(?:跨行|自行)交易|ATM|網路跨行)\s*/, "")
        .replace(/^(?:轉帳轉入|轉入|轉出)(?=\S)/, "")
        .trim(),
    );
    const label = channel ?? "";
    if (!detail) return label || (amount < 0 ? "自動扣款" : "自動入帳");
    const plain = WHOLE[detail];
    if (!label) return plain ? describe(plain, amount) : detail;
    return `${label} · ${detail}`;
  }
  // 「利 息」這類中間補空白的名稱，拿掉空白再比對。
  const whole = WHOLE[text.replace(/ /g, "")] ?? WHOLE[head];
  if (whole)
    return [
      describe(whole, amount),
      WHOLE[head] && split >= 0 ? accounts(text.slice(split + 3)) : "",
    ]
      .filter(Boolean)
      .join(" · ");
  const renamed = accounts(text);
  // 沒有可改的就保留銀行原文，不動全形字與空白。
  return renamed === text ? name : renamed;
}
