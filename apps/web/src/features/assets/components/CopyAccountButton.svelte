<script lang="ts">
  import { Check, Copy } from "@lucide/svelte";
  import Icon from "@/shared/ui/Icon.svelte";

  let {
    text,
    label,
    copyTitle = "複製帳號",
  }: {
    text: string;
    /** 用於按鈕的無障礙名稱，例如「薪轉戶帳號」。 */
    label: string;
    /** 滑鼠提示；複製成功後改為「已複製」。 */
    copyTitle?: string;
  } = $props();

  let status = $state<"idle" | "copied" | "error">("idle");
  let resetTimer: ReturnType<typeof setTimeout> | undefined;

  async function writeClipboard(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // 部分行動瀏覽器沒有 Clipboard API，改走選取後複製。
    }
    const input = document.createElement("textarea");
    input.value = value;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.left = "-9999px";
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand("copy");
    input.remove();
    if (!copied) throw new Error("copy failed");
  }

  async function copy(event: MouseEvent) {
    event.stopPropagation();
    clearTimeout(resetTimer);
    try {
      await writeClipboard(text);
      status = "copied";
      resetTimer = setTimeout(() => (status = "idle"), 2000);
    } catch {
      status = "error";
    }
  }

  $effect(() => () => clearTimeout(resetTimer));
</script>

<span class="inline-flex shrink-0 flex-col items-center">
  <button
    type="button"
    class="-my-1 inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-steel hover:text-steel/80"
    aria-label={status === "copied" ? `已複製${label}` : `複製${label}`}
    title={status === "copied" ? "已複製" : copyTitle}
    onclick={copy}
  >
    <Icon
      icon={status === "copied" ? Check : Copy}
      size="sm"
      class={status === "copied" ? "text-moss" : ""}
    />
  </button>
  <span
    role="status"
    aria-live="polite"
    class={status === "error" ? "text-caption text-coral" : "sr-only"}
  >
    {#if status === "error"}
      無法自動複製，請長按帳號手動複製。
    {:else if status === "copied"}
      已複製{label}
    {/if}
  </span>
</span>
