<script lang="ts">
  import type { Snippet } from "svelte";
  import { Dialog } from "bits-ui";
  import { X } from "@lucide/svelte";

  let {
    title,
    description = "",
    onClose,
    children,
  }: {
    title: string;
    description?: string;
    onClose: () => void;
    children: Snippet;
  } = $props();
</script>

<!-- 開啟時才掛載；由外層決定顯示哪一個對話框。 -->
<Dialog.Root open onOpenChange={(open) => !open && onClose()}>
  <Dialog.Portal>
    <Dialog.Overlay class="fixed inset-0 z-[70] bg-inverse/45" />
    <Dialog.Content
      class="fixed inset-x-0 bottom-0 z-[70] flex max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl bg-paper shadow-2xl outline-none md:inset-auto md:left-1/2 md:top-[8vh] md:max-h-[84vh] md:w-[calc(100%-3rem)] md:max-w-lg md:-translate-x-1/2 md:rounded-2xl"
    >
      <div class="flex items-start gap-3 px-5 pb-3 pt-5">
        <div class="min-w-0 flex-1">
          <Dialog.Title level={2} class="text-xl font-semibold"
            >{title}</Dialog.Title
          >
          <Dialog.Description
            class={description ? "mt-1 text-caption text-subtle" : "sr-only"}
            >{description || title}</Dialog.Description
          >
        </div>
        <Dialog.Close
          aria-label="關閉"
          class="-mr-2 -mt-1 flex size-10 shrink-0 items-center justify-center rounded-full text-subtle hover:bg-ink/5"
          ><X class="size-5" /></Dialog.Close
        >
      </div>
      <div
        class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        {@render children()}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
