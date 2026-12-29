import type { BudgetOwner, BudgetOwnerTab } from "@taiwan-fin-hub/shared";
import { queryOptions } from "@tanstack/svelte-query";
import type { ApiClient } from "@/shared/api/client";
import { queryKeys } from "@/shared/api/query-keys";

export const ownerTabsQuery = (getApi: () => ApiClient) =>
  queryOptions({
    queryKey: queryKeys.ownerTabs,
    queryFn: async () => {
      const budget = await getApi().get<{ tabs: BudgetOwnerTab[] }>(
        `/api/budget?month=${new Date().toISOString().slice(0, 7)}`,
      );
      return budget.tabs;
    },
  });

export function ownerName(
  id: BudgetOwner | null | undefined,
  tabs: readonly BudgetOwnerTab[] | undefined,
) {
  if (!id) return "我的";
  return (
    tabs?.find((tab) => tab.id === id)?.name ?? (id === "me" ? "我的" : id)
  );
}

export const createOwnerTab = (
  api: ApiClient,
  input: { name: string; kind?: "personal" | "shared" },
) => api.post<{ id: string }>("/api/budget/owners", input);

export const renameOwnerTab = (api: ApiClient, id: string, name: string) =>
  api.put(`/api/budget/owners/${encodeURIComponent(id)}`, { name });
