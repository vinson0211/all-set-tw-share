/**
 * 依保險公司常見名稱找官方標誌（來源是各公司官網或官方 App 圖示，統一成白底、
 * 同樣大小）。沒有官方圖檔的公司不自己畫，file 留 null，改顯示字首徽章。
 */
const INSURERS: [RegExp, string | null, string, string][] = [
  // 三商美邦人壽 2026/12/1 更名為玉山人壽，要排在其他規則前面。
  [/玉山人壽|三商/, "esun.webp", "玉山", "#00a19b"],
  [/國泰/, "cathay.webp", "國泰", "#00a651"],
  [/遠雄/, "farglory.webp", "遠雄", "#e60012"],
  [/泰安/, "taian.webp", "泰安", "#c8102e"],
  [/新光/, "shinkong.webp", "新光", "#e31c23"],
  [/南山/, "nanshan.webp", "南山", "#005eb8"],
  [/富邦/, "fubon.webp", "富邦", "#0072ce"],
  [/台灣人壽|臺灣人壽|台壽/, null, "台壽", "#e60012"],
  [/宏泰/, "hontai.webp", "宏泰", "#005bac"],
  [/友邦|AIA/i, "aia.webp", "友邦", "#d31145"],
  [/全球人壽|全球/, "transglobe.webp", "全球", "#1d4f91"],
  [/凱基人壽|中國人壽/, "kgi.webp", "凱基", "#003087"],
  [/安聯/, null, "安聯", "#003781"],
  [/元大/, "yuanta.webp", "元大", "#0068b7"],
  [/明台/, null, "明台", "#0054a6"],
  [/和泰/, null, "和泰", "#e10600"],
  [/新安東京|東京海上/, null, "新安", "#e60012"],
  [/旺旺友聯|友聯產/, null, "旺旺", "#f15a22"],
];

export interface InsurerLogoMatch {
  file: string | null;
  monogram: string;
  color: string;
}

export function insurerLogoMatch(name: string): InsurerLogoMatch | null {
  const found = INSURERS.find(([pattern]) => pattern.test(name));
  return found ? { file: found[1], monogram: found[2], color: found[3] } : null;
}

export function insurerMonogram(name: string) {
  const trimmed = name.replace(/人壽|產險|產物|保險|股份有限公司/g, "").trim();
  return (trimmed || name).slice(0, 2);
}

export function insurerFallbackColor(name: string) {
  const palette = ["#3e6f7c", "#b07d2b", "#8f5674", "#556b2f", "#b75b45"];
  let hash = 0;
  for (const char of name)
    hash = (hash + char.charCodeAt(0) * 17) % palette.length;
  return palette[hash]!;
}
