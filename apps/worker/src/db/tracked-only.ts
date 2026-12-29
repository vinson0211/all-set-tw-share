/** 券商帳戶在 `tracked_only_assets.ref` 的格式。 */
export function brokerRef(brokerNo: string, brokerAccount: string) {
  return `${brokerNo}|${brokerAccount}`;
}

/** 分享版的資產都算進使用者自己的資產。 */
export function trackedOnlyBankSql(_accountId: string) {
  return "0";
}

/** 帳戶在預算設定中屬於其他分頁。 */
export function householdBankSql(accountId: string) {
  return `EXISTS (SELECT 1 FROM budget_accounts household
    WHERE household.account_id = ${accountId} AND household.owner <> 'me')`;
}

/** 銀行帳戶屬於哪個分頁；沒有設定時為 NULL。 */
export function bankOwnerSql(accountId: string) {
  return `(SELECT household.owner FROM budget_accounts household
    WHERE household.account_id = ${accountId} AND household.owner <> 'me')`;
}

/** 分享版不再把帳戶排除在淨資產之外。 */
export function notOwnBankSql(_accountId: string) {
  return "0";
}

/** 分享版的持股都計入資產。 */
export function trackedOnlyBrokerSql(_position: string) {
  return "0";
}

/** 持倉所屬的券商帳戶是哪個分頁的；自己的或沒有設定時為 NULL。 */
export function brokerOwnerSql(position: string) {
  return `(SELECT tracked.owner FROM tracked_only_assets tracked
    WHERE tracked.kind = 'broker'
      AND tracked.ref = ${position}.broker_no || '|' || ${position}.broker_account)`;
}
