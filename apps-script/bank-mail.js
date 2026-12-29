/* global Gmail, PropertiesService, Utilities, ContentService */
/**
 * 讓「不用記帳」讀取 Chase 與 M&T 的通知信。
 * 只有讀信權限（gmail.readonly），無法寄信、改信或刪信；
 * 只查這兩家銀行寄來的信，驗證碼的信會略過。
 *
 * 1. 執行 setup，複製下方紀錄顯示的「連線碼」。
 * 2. 部署 → 新增部署作業 → 網頁應用程式；執行身分選「我」，存取權選「所有人」。
 * 3. 把網址與連線碼填進網站的「設定 → 資料來源 → 美國銀行通知信」。
 */
const SEARCH =
  'from:(no.reply.alerts@chase.com OR mtb.com) -subject:"verification code" newer_than:100d';
const SENDER = /@(?:[\w-]+\.)*(?:chase|mtb)\.com>?\s*$/i;
const SECRET_MAIL = /verification code|one-time code|passcode/i;

// oxlint-disable-next-line no-unused-vars -- 由 Apps Script 編輯器執行
function setup() {
  const properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty("KEY"))
    properties.setProperty(
      "KEY",
      (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ""),
    );
  Gmail.Users.Messages.list("me", { q: SEARCH, maxResults: 1 });
  console.log("連線碼：" + properties.getProperty("KEY"));
}

// oxlint-disable-next-line no-unused-vars -- 由網頁應用程式呼叫
function doPost(event) {
  const key = PropertiesService.getScriptProperties().getProperty("KEY");
  let given = "";
  try {
    given = JSON.parse(event.postData.contents).key;
  } catch {
    given = "";
  }
  if (!key || given !== key) return reply({ ok: false, error: "KEY" });
  const listed = Gmail.Users.Messages.list("me", {
    q: SEARCH,
    maxResults: 300,
  });
  const messages = [];
  for (const { id } of listed.messages || []) {
    const mail = Gmail.Users.Messages.get("me", id, { format: "full" });
    const header = (name) =>
      (
        mail.payload.headers.find(
          (item) => item.name.toLowerCase() === name,
        ) || { value: "" }
      ).value;
    const subject = header("subject");
    const body = readBody(mail.payload);
    if (!SENDER.test(header("from"))) continue;
    if (SECRET_MAIL.test(subject + " " + body.slice(0, 600))) continue;
    messages.push({
      id,
      date: new Date(Number(mail.internalDate)).toISOString(),
      from: header("from"),
      subject,
      body: body.slice(0, 4000),
    });
  }
  return reply({ ok: true, messages });
}

function readBody(payload) {
  const parts = [payload];
  for (let index = 0; index < parts.length; index += 1)
    parts.push(...(parts[index].parts || []));
  const find = (type) =>
    parts.find((part) => part.mimeType === type && part.body && part.body.data);
  const html = find("text/html");
  const part = html || find("text/plain");
  if (!part) return "";
  const data = part.body.data;
  const text = Utilities.newBlob(
    typeof data === "string" ? Utilities.base64DecodeWebSafe(data) : data,
  ).getDataAsString("UTF-8");
  return html ? htmlToText(text) : text;
}

/** 每個表格欄位、段落各成一行，供網站依「標籤／值」讀取。 */
function htmlToText(html) {
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<br\b[^>]*>|<\/(?:td|th|tr|p|div|h\d|li|table)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(/&(amp|lt|gt|quot|nbsp);/g, (_, name) => entities[name])
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();
}

function reply(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
