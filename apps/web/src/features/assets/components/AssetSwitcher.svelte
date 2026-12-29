<script lang="ts">
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import { tick } from "svelte";
  import { shortInstitutionName } from "@/shared/ui/bank-logo";
  import AssetMark from "./AssetMark.svelte";

  /**
   * 用標誌切換金融機構與其他資產；手機左右滑，選中的停在中間，電腦整排攤開。
   * 沒有選時看全部，所以標誌列只放真正的帳戶。
   */
  export interface SwitcherItem {
    key: string;
    kind:
      | "all"
      | "institution"
      | "manual-bank"
      | "investments"
      | "crypto"
      | "manual-assets";
    label: string;
    detail: string;
    amount: string;
    /** 標誌下方的簡短金額，不用逐一點開就能比較。 */
    brief: string;
    note: string;
    muted: boolean;
  }
  let {
    items,
    overview,
    active,
    onselect,
  }: {
    items: SwitcherItem[];
    /** 沒有選任何一家時的總計。 */
    overview: SwitcherItem;
    active: string;
    onselect: (key: string) => void;
  } = $props();

  const index = $derived(items.findIndex((item) => item.key === active));
  const current = $derived(items[index] ?? overview);
  const showAll = () => onselect(overview.key);

  let strip = $state<HTMLElement>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** 程式帶動的捲動不能再反過來改選取。 */
  let moving = false;
  const slides = () =>
    (strip?.scrollWidth ?? 0) > (strip?.clientWidth ?? 0) + 1;

  async function center(key: string, smooth: boolean) {
    await tick();
    const target = strip?.querySelector<HTMLElement>(
      `[data-key="${CSS.escape(key)}"]`,
    );
    if (!strip || !target || !slides()) return;
    const left = Math.max(
      0,
      Math.min(
        strip.scrollWidth - strip.clientWidth,
        target.offsetLeft - (strip.clientWidth - target.offsetWidth) / 2,
      ),
    );
    if (Math.abs(strip.scrollLeft - left) < 2) return;
    moving = true;
    strip.scrollTo({
      left,
      behavior:
        smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "smooth"
          : "auto",
    });
  }
  let ready = false;
  $effect(() => {
    void center(active, ready);
    ready = true;
  });

  function settle() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (moving) {
        moving = false;
        return;
      }
      if (!strip || !slides()) return;
      const middle = strip.scrollLeft + strip.clientWidth / 2;
      const nearest = [...strip.querySelectorAll<HTMLElement>("[data-key]")]
        .map((node) => ({
          key: node.dataset.key!,
          gap: Math.abs(node.offsetLeft + node.offsetWidth / 2 - middle),
        }))
        .sort((a, b) => a.gap - b.gap)[0];
      if (nearest && nearest.key !== active) onselect(nearest.key);
    }, 120);
  }
  const step = (by: number) => {
    const next = items[index + by] ?? overview;
    onselect(next.key);
  };
</script>

<div
  bind:this={strip}
  onscroll={settle}
  onpointerdown={() => (moving = false)}
  onwheel={() => (moving = false)}
  role="group"
  aria-label="切換帳戶與資產"
  class="relative -mx-4 flex snap-x snap-mandatory overflow-x-auto px-[calc(50%-1.75rem)] pt-3 pb-1 [scrollbar-width:none] max-md:[mask-image:linear-gradient(to_right,transparent,black_18%,black_82%,transparent)] md:mx-0 md:snap-none md:flex-wrap md:gap-y-5 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden"
>
  {#each items as item (item.key)}
    {@const selected = item.key === active}
    <button
      type="button"
      data-key={item.key}
      aria-pressed={selected}
      aria-label={item.label}
      onclick={() => (selected ? showAll() : onselect(item.key))}
      class="group flex w-22 shrink-0 cursor-pointer snap-center flex-col items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span
        class={`grid size-17 place-items-center rounded-full transition duration-300 ease-out motion-reduce:transition-none ${selected ? "ring-2 ring-steel ring-offset-4 ring-offset-paper" : "scale-[0.76] md:scale-[0.84] md:group-hover:scale-[0.92]"} ${item.muted && !selected ? "opacity-45" : ""}`}
      >
        <AssetMark
          kind={item.kind}
          name={item.label}
          bankCode={item.key.startsWith("bank:") ? item.key.slice(5) : null}
          large
        />
      </span>
      <span
        class={`mt-3 max-w-full truncate text-sm ${selected ? "font-semibold" : item.muted ? "text-subtle/70" : "text-subtle"}`}
        >{shortInstitutionName(item.label)}</span
      >
      <!-- 選中的那一家，下方就有完整金額，手機不重複寫。 -->
      <span
        class={`mt-0.5 text-caption tabular-nums ${item.muted ? "text-subtle/70" : "text-subtle"} ${selected ? "max-md:invisible" : ""}`}
        >{item.brief}</span
      >
    </button>
  {/each}
</div>

<div>
  <div class="mt-4 h-7 max-md:hidden">
    {#if index >= 0}
      <button
        type="button"
        onclick={showAll}
        class="-ml-1 inline-flex min-h-7 cursor-pointer items-center gap-0.5 text-sm font-medium text-steel hover:text-steel/80"
        ><ChevronLeft class="size-4" aria-hidden="true" />看全部</button
      >
    {/if}
  </div>
  <div class="flex items-center justify-between gap-2 max-md:mt-2">
    <button
      type="button"
      aria-label="上一個"
      disabled={index < 0}
      onclick={() => step(-1)}
      class="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-steel active:bg-ink/10 disabled:invisible md:hidden"
      ><ChevronLeft class="size-5" aria-hidden="true" /></button
    >
    <div
      class="min-w-0 text-center md:flex md:w-full md:items-end md:justify-between md:gap-6 md:text-left"
      aria-live="polite"
    >
      <div class={index < 0 ? "max-md:mb-1" : "max-md:sr-only"}>
        <h2
          id="asset-heading"
          tabindex="-1"
          class="text-xl font-semibold outline-none max-md:text-sm"
        >
          {current.label}
        </h2>
        <p class="mt-1 text-caption text-subtle max-md:hidden">
          {current.detail}
        </p>
      </div>
      <div class="md:text-right">
        <p
          class={`text-3xl font-medium tracking-tight tabular-nums ${current.muted ? "text-subtle" : ""}`}
        >
          {current.amount}
        </p>
        <p class="mt-1 text-caption tabular-nums text-subtle">
          <span class="md:hidden">{current.detail}</span>{#if current.note}<span
              class="md:hidden">{" · "}</span
            ><span class="text-coral">{current.note}</span>{/if}
        </p>
      </div>
    </div>
    <button
      type="button"
      aria-label="下一個"
      disabled={index >= items.length - 1}
      onclick={() => step(1)}
      class="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-steel active:bg-ink/10 disabled:invisible md:hidden"
      ><ChevronRight class="size-5" aria-hidden="true" /></button
    >
  </div>
  {#if index >= 0}
    <button
      type="button"
      onclick={showAll}
      class="mx-auto mt-1 flex min-h-10 cursor-pointer items-center px-4 text-sm font-medium text-steel md:hidden"
      >看全部</button
    >
  {/if}
</div>
