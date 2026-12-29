/** 沒有銀行代碼時，依名稱找標誌；同一集團的證券與銀行共用標誌。 */
const NAMES: [RegExp, string][] = [
  [/^chase/i, "chase.svg"],
  [/^m&t/i, "mtb.svg"],
  [/台新/, "812.webp"],
  [/國泰/, "013.webp"],
  [/玉山/, "808.webp"],
  [/永豐/, "807.webp"],
  [/元大/, "806.webp"],
  [/富邦/, "012.webp"],
  [/凱基/, "809.webp"],
  [/中國信託|中信/, "822.webp"],
  [/第一金|第一銀/, "007.webp"],
  [/華南/, "008.webp"],
  [/兆豐/, "017.webp"],
  [/土地銀|土銀/, "005.webp"],
  [/合作金庫|合庫/, "006.webp"],
  [/[台臺]灣銀|[台臺]銀/, "004.webp"],
  [/彰化銀|彰銀/, "009.webp"],
  [/將來/, "823.webp"],
  [/^line bank|連線(?:商業)?銀行/i, "824.webp"],
];

/** 標誌的圖檔名稱；找不到時為 null，改顯示文字。 */
export function bankLogoFile(name: string, bankCode?: string | null) {
  if (bankCode) return `${bankCode}.webp`;
  return NAMES.find(([pattern]) => pattern.test(name))?.[1] ?? null;
}

/** 手動維護餘額的銀行帳戶以「銀行名稱 末四碼」命名，回傳銀行名稱；其他手動資產為 null。 */
export function manualBankName(name: string) {
  const bank = /^(.+?)\s+\d{4}$/.exec(name.trim())?.[1];
  return bank && NAMES.some(([pattern]) => pattern.test(bank)) ? bank : null;
}

/** 標誌下方或圓圈裡的簡稱，去掉「銀行」等字。 */
export function shortInstitutionName(name: string) {
  return (
    name
      .replace(/^中華郵政.*/, "郵局")
      .replace(/^連線(?:商業)?銀行$/, "LINE Bank")
      .replace(/(?<!^LINE) Bank$/, "")
      .replace(/(國際)?(商業)?銀行$|世華(銀行)?$/g, "") || name
  );
}
