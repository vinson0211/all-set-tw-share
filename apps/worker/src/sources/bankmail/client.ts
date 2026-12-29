import { z } from "zod";
import {
  BankmailSetupError,
  bankMailMessageSchema,
  isBankmailScriptUrl,
  type BankMailMessage,
} from "./protocol";

const responseSchema = z.union([
  z.object({ ok: z.literal(true), messages: z.array(bankMailMessageSchema) }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

/** 向使用者的 Apps Script 取得通知信；連線碼放在 body，不出現在網址。 */
export async function fetchBankMails(input: {
  scriptUrl: string;
  scriptKey: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
}): Promise<BankMailMessage[]> {
  if (!isBankmailScriptUrl(input.scriptUrl))
    throw new BankmailSetupError(
      "Apps Script 網址不正確，應以 https://script.google.com/macros/s/ 開頭、/exec 結尾。",
    );
  const response = await (input.fetcher ?? fetch)(input.scriptUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({ key: input.scriptKey }),
    signal: input.signal,
  });
  const text = await response.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // 需要登入或授權時，Google 會回傳網頁而不是資料。
    if (response.status < 500)
      throw new BankmailSetupError(
        "Google 沒有回傳資料，請確認部署時「存取權」選了「所有人」，並已執行過 setup 完成授權。",
      );
    throw new Error(`Apps Script 暫時無法使用（HTTP ${response.status}）`);
  }
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) throw new Error("通知信資料格式不符。");
  if (!parsed.data.ok)
    throw new BankmailSetupError("連線碼不正確，請重新執行 setup 後複製。");
  return parsed.data.messages;
}
