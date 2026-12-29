import type { SyncTrigger } from "../../db";
import { requireConnectorSettings } from "../../features/sync/config";
import { parsePublicConnectorConfig } from "../../features/sync/connector-state";
import { NeedsUserActionError } from "../../features/sync/errors";
import type { SyncEnv } from "../../features/sync/execution";
import { persistStagedSyncWrite } from "../../features/sync/persistence";
import {
  bankAccountRecord,
  bankBalanceSnapshotRecord,
  bankTransactionRecord,
  creditCardBillRecord,
} from "../../features/sync/record-mapper";
import type { SyncOutcome } from "../../features/sync/types";
import {
  dateFromIso,
  rebuildBankDepositHistory,
} from "../../features/net-worth/service";
import { configEncryptionKey } from "../../platform/config";
import { decryptJson } from "../../platform/crypto";
import { fetchBankMails } from "./client";
import {
  BankmailSetupError,
  parseBankMails,
  parseBankmailConfig,
} from "./protocol";

export async function syncBankmail(
  env: SyncEnv,
  trigger: SyncTrigger,
): Promise<SyncOutcome> {
  const connectorId = "bankmail";
  const scope = "all";
  const settings = await requireConnectorSettings(env.DB, connectorId);
  const config = parseBankmailConfig({
    ...(await decryptJson<Record<string, unknown>>(
      settings.encrypted_config,
      configEncryptionKey(env),
    )),
    ...parsePublicConnectorConfig(connectorId, settings.public_config),
  });
  if (!config.scriptUrl || !config.scriptKey)
    throw new NeedsUserActionError("請先填入 Apps Script 網址與連線碼。");

  console.log(`[sync] ${connectorId}/${scope}: starting trigger=${trigger}`);
  const messages = await fetchBankMails({
    scriptUrl: config.scriptUrl,
    scriptKey: config.scriptKey,
    signal: env.syncSignal,
  }).catch((error: unknown) => {
    if (error instanceof BankmailSetupError)
      throw new NeedsUserActionError(error.message);
    throw error;
  });
  const date = new Date();
  const now = date.toISOString();
  const data = parseBankMails(messages, date);
  console.log(
    `[sync] ${connectorId}/${scope}: mails=${messages.length} accounts=${data.accounts.length} transactions=${data.transactions.length} bills=${data.bills.length} unrecognized=${data.unrecognized}`,
  );

  const records = [
    ...data.accounts.map((row) => bankAccountRecord(connectorId, row, now)),
    ...data.snapshots.map((row) =>
      bankBalanceSnapshotRecord(connectorId, row, now),
    ),
    ...data.transactions.map((row) =>
      bankTransactionRecord(connectorId, row, now),
    ),
    ...data.bills.map((row) => creditCardBillRecord(connectorId, row, now)),
  ];
  const newRecords = await persistStagedSyncWrite(env.DB, {
    records,
    settingsGuard: {
      connectorId,
      encryptedConfig: settings.encrypted_config,
    },
  });
  if (data.snapshots.length > 0)
    await rebuildBankDepositHistory(env.DB, [dateFromIso(now)]);
  return {
    success: true,
    connectorId,
    scope,
    records: records.length,
    newRecords,
    cursorUpdated: false,
  };
}
