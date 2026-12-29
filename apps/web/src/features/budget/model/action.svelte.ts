import { useQueryClient } from "@tanstack/svelte-query";
import { messageFromError } from "@/shared/api/client";
import { queryKeys } from "@/shared/api/query-keys";

/** 送出一次預算變更，成功後重新讀取所有月份。須在元件初始化時建立。 */
export function createBudgetAction() {
  const queryClient = useQueryClient();
  let busy = $state(false);
  let error = $state<string | null>(null);
  return {
    get busy() {
      return busy;
    },
    get error() {
      return error;
    },
    async run(action: () => Promise<unknown>) {
      if (busy) return false;
      busy = true;
      error = null;
      try {
        await action();
        await queryClient.invalidateQueries({ queryKey: queryKeys.budget });
        return true;
      } catch (cause) {
        error = messageFromError(cause);
        return false;
      } finally {
        busy = false;
      }
    },
  };
}
