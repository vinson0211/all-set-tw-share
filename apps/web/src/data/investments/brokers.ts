/** 主要券商的代號開頭；分公司代號不同，但開頭相同。 */
const BROKER_PREFIXES: Readonly<Record<string, string>> = {
  "102": "合庫證券",
  "103": "土銀證券",
  "104": "臺銀證券",
  "538": "第一金證券",
  "585": "統一證券",
  "592": "元富證券",
  "616": "中國信託證券",
  "700": "兆豐證券",
  "815": "台新證券",
  "884": "玉山證券",
  "888": "國泰證券",
  "918": "群益金鼎證券",
  "920": "凱基證券",
  "930": "華南永昌證券",
  "960": "富邦證券",
  "980": "元大證券",
  "9A0": "永豐金證券",
};

/** 券商名稱：以集保給的名稱為準，沒有時才依代號判斷。 */
export function brokerLabel(brokerNo: string, brokerName?: string | null) {
  const name = brokerName?.replace(/股份有限公司|[（(]股[)）]公司/g, "").trim();
  return (
    name ||
    BROKER_PREFIXES[brokerNo.slice(0, 3).toUpperCase()] ||
    `券商 ${brokerNo}`
  );
}

/** 標誌列用的簡稱；銀行兼營的證券商也寫成證券，才不會和同一家的存款混淆。 */
export function shortBrokerName(name: string) {
  if (/土地銀|土銀/.test(name)) return "土銀證券";
  const short = name.replace(/(綜合|金鼎|金)?證券$/, "證券");
  return short.endsWith("證券")
    ? short
    : short.replace(/(商業)?銀行$/, "") + "證券";
}
