import { keepPreviousData, queryOptions } from "@tanstack/svelte-query";
import type { ApiClient } from "@/shared/api/client";
import { queryKeys } from "@/shared/api/query-keys";
import type {
  AccountHistoryRow,
  BrokerHistoryRow,
  ExchangeRateRow,
  ManualAssetHistoryEntry,
  ManualAssetRow,
  NetWorthHistoryRow,
  NetWorthHistoryScope,
} from "./types";

type ApiProvider = () => ApiClient;

export const manualAssetsQuery = (getApi: ApiProvider) =>
  queryOptions({
    queryKey: queryKeys.manualAssets,
    queryFn: () => getApi().get<ManualAssetRow[]>("/api/manual-assets"),
  });

export const manualAssetHistoryQuery = (
  getApi: ApiProvider,
  assetId: string | null,
) =>
  queryOptions({
    queryKey: queryKeys.manualAssetHistory(assetId ?? ""),
    queryFn: () =>
      getApi().get<ManualAssetHistoryEntry[]>(
        `/api/manual-assets/${assetId}/history`,
      ),
    enabled: Boolean(assetId),
  });

export const exchangeRatesQuery = (getApi: ApiProvider) =>
  queryOptions({
    queryKey: queryKeys.exchangeRates,
    queryFn: () => getApi().get<ExchangeRateRow[]>("/api/exchange-rates"),
  });

export const exchangeRateCurrenciesQuery = (getApi: ApiProvider) =>
  queryOptions({
    queryKey: queryKeys.exchangeRateCurrencies,
    queryFn: () => getApi().get<string[]>("/api/exchange-rates/currencies"),
    staleTime: 0,
  });

export const netWorthHistoryQuery = (
  getApi: ApiProvider,
  scope: NetWorthHistoryScope = "mine",
) =>
  queryOptions({
    queryKey: queryKeys.netWorthHistoryScope(scope),
    queryFn: () =>
      getApi().get<NetWorthHistoryRow[]>(
        `/api/history/net-worth/chart?scope=${scope}`,
      ),
    // 切換範圍時先保留目前的線，載入後再更新，避免圖表閃爍。
    placeholderData: keepPreviousData,
  });

export const accountHistoryQuery = (getApi: ApiProvider) =>
  queryOptions({
    queryKey: queryKeys.accountHistory,
    queryFn: () =>
      getApi().get<AccountHistoryRow[]>("/api/history/net-worth/accounts"),
  });

export const brokerHistoryQuery = (getApi: ApiProvider) =>
  queryOptions({
    queryKey: queryKeys.brokerHistory,
    queryFn: () =>
      getApi().get<BrokerHistoryRow[]>("/api/history/net-worth/brokers"),
  });
