/** 信用卡的標準比例（85.6 × 54 公釐）。 */
export const CARD_RATIO = 85.6 / 54;
const WIDTH = 640;

/** 把選的圖片裁成信用卡比例、縮小，轉成可以直接保存的 data URL。 */
export async function readCardImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const height = Math.round(WIDTH / CARD_RATIO);
    const scale = Math.max(WIDTH / bitmap.width, height / bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = height;
    canvas
      .getContext("2d")!
      .drawImage(
        bitmap,
        (WIDTH - bitmap.width * scale) / 2,
        (height - bitmap.height * scale) / 2,
        bitmap.width * scale,
        bitmap.height * scale,
      );
    // Safari 不支援輸出 webp 時會退回 png，檔案太大，所以改用 jpeg。
    const webp = canvas.toDataURL("image/webp", 0.82);
    return webp.startsWith("data:image/webp")
      ? webp
      : canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    bitmap.close();
  }
}
