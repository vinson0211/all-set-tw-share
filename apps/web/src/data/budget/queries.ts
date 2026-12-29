import type {
  BudgetAccountInput,
  BudgetAssignmentInput,
  BudgetCardInput,
  BudgetMoveInput,
  BudgetPlanInput,
  BudgetPotInput,
  BudgetResponse,
  BudgetSettingsInput,
} from "@taiwan-fin-hub/shared";
import { keepPreviousData, queryOptions } from "@tanstack/svelte-query";
import type { ApiClient } from "@/shared/api/client";
import { queryKeys } from "@/shared/api/query-keys";

export const budgetQuery = (getApi: () => ApiClient, month: string) =>
  queryOptions({
    queryKey: queryKeys.budgetMonth(month),
    queryFn: () => getApi().get<BudgetResponse>(`/api/budget?month=${month}`),
    // 切換月份時先保留目前畫面，避免整頁閃爍。
    placeholderData: keepPreviousData,
  });

const potPath = (id: string) => `/api/budget/pots/${encodeURIComponent(id)}`;

export const createBudgetPots = (api: ApiClient, pots: BudgetPotInput[]) =>
  api.post<{ ids: string[] }>("/api/budget/pots", { pots });
export const updateBudgetPot = (
  api: ApiClient,
  id: string,
  pot: BudgetPotInput,
) => api.put(potPath(id), pot);
export const deleteBudgetPot = (api: ApiClient, id: string) =>
  api.delete(potPath(id));
export const saveBudgetPlan = (api: ApiClient, plan: BudgetPlanInput) =>
  api.put("/api/budget/plan", plan);
export const createBudgetMove = (api: ApiClient, move: BudgetMoveInput) =>
  api.post<{ id: string }>("/api/budget/moves", move);
export const deleteBudgetMove = (api: ApiClient, id: string) =>
  api.delete(`/api/budget/moves/${encodeURIComponent(id)}`);
export const assignBudgetEntry = (
  api: ApiClient,
  input: BudgetAssignmentInput,
) => api.put("/api/budget/assignments", input);
export const saveBudgetAccounts = (
  api: ApiClient,
  accounts: BudgetAccountInput[],
) => api.put("/api/budget/accounts", { accounts });
const cardPath = (id: string) => `/api/budget/cards/${encodeURIComponent(id)}`;

export const budgetCardImage = (id: string, version: string) =>
  `${cardPath(id)}/image?v=${encodeURIComponent(version)}`;
export const createBudgetCard = (api: ApiClient, card: BudgetCardInput) =>
  api.post<{ id: string }>("/api/budget/cards", card);
export const updateBudgetCard = (
  api: ApiClient,
  id: string,
  card: BudgetCardInput,
) => api.put(cardPath(id), card);
export const deleteBudgetCard = (api: ApiClient, id: string) =>
  api.delete(cardPath(id));
export const saveBudgetSettings = (
  api: ApiClient,
  settings: BudgetSettingsInput,
) => api.put("/api/budget/settings", settings);
