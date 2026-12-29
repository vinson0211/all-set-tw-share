import type {
  InsurancePoliciesResponse,
  InsurancePolicyInput,
  InsurancePolicyMutationResponse,
  InsurancePolicyWriteResponse,
} from "@taiwan-fin-hub/shared";
import { queryOptions } from "@tanstack/svelte-query";
import type { ApiClient } from "@/shared/api/client";
import { queryKeys } from "@/shared/api/query-keys";

type ApiProvider = () => ApiClient;

export const insurancePoliciesQuery = (getApi: ApiProvider) =>
  queryOptions({
    queryKey: queryKeys.insurancePolicies,
    queryFn: () =>
      getApi().get<InsurancePoliciesResponse>("/api/insurance/policies"),
  });

export function createInsurancePolicy(
  api: ApiClient,
  input: InsurancePolicyInput,
) {
  return api.post<InsurancePolicyWriteResponse>(
    "/api/insurance/policies",
    input,
  );
}

export function updateInsurancePolicy(
  api: ApiClient,
  id: string,
  input: InsurancePolicyInput,
) {
  return api.put<InsurancePolicyMutationResponse>(
    `/api/insurance/policies/${id}`,
    input,
  );
}

export function deleteInsurancePolicy(api: ApiClient, id: string) {
  return api.delete<InsurancePolicyMutationResponse>(
    `/api/insurance/policies/${id}`,
  );
}
