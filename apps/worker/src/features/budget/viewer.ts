import {
  DEFAULT_BUDGET_SETTINGS,
  type BudgetAccess,
  type BudgetOwner,
  type BudgetOwnerTab,
  type BudgetSettings,
} from "@taiwan-fin-hub/shared";
import { listOwnerTabs, readBudgetSettings } from "./repository";

export type BudgetViewer = "owner" | "partner";

export async function getBudgetSettings(
  db: D1Database,
): Promise<BudgetSettings> {
  const saved = await readBudgetSettings(db);
  return {
    ...DEFAULT_BUDGET_SETTINGS,
    ...saved,
    access: { ...DEFAULT_BUDGET_SETTINGS.access, ...saved.access },
  };
}

/** 只有登入 email 與設定相符的人是另一位使用者，其餘登入者都是網站主人。 */
export function budgetViewer(
  settings: BudgetSettings,
  email: string | undefined,
): BudgetViewer {
  return settings.partnerEmail && email?.toLowerCase() === settings.partnerEmail
    ? "partner"
    : "owner";
}

export function budgetAccess(
  settings: BudgetSettings,
  viewer: BudgetViewer,
  tabs: BudgetOwnerTab[],
): Record<BudgetOwner, BudgetAccess> {
  const partnerTab = settings.partnerOwnerId;
  return Object.fromEntries(
    tabs.map((tab): [BudgetOwner, BudgetAccess] => {
      const own =
        viewer === "partner"
          ? tab.id === partnerTab
          : tab.id !== partnerTab || !settings.partnerEmail;
      return [tab.id, own ? "edit" : (settings.access[tab.id] ?? "none")];
    }),
  );
}

export async function resolveViewer(db: D1Database, email: string | undefined) {
  const [settings, tabs] = await Promise.all([
    getBudgetSettings(db),
    listOwnerTabs(db),
  ]);
  const viewer = budgetViewer(settings, email);
  return {
    settings,
    viewer,
    tabs,
    access: budgetAccess(settings, viewer, tabs),
  };
}
