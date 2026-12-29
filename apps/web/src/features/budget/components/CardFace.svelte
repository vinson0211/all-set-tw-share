<script lang="ts">
  import BankLogo from "@/shared/ui/BankLogo.svelte";

  /** 卡面：有放圖片就用圖片，沒有就用銀行標誌和卡名。 */
  let {
    name,
    last4,
    institution,
    image,
    color,
    tone,
    lift = false,
  }: {
    name: string;
    last4: string | null;
    institution: string;
    image: string | null;
    /** 自己選的底色；沒有選時依順序給一個。 */
    color: string | null;
    /** 沒有圖片時的底色，讓同一家銀行的卡分得出來。 */
    tone: number;
    /** 滑鼠移上去時浮起來，並跟著滑鼠微微傾斜。 */
    lift?: boolean;
  } = $props();
  /** 底色亮就用深色字，不然看不清楚。 */
  const dark = $derived.by(() => {
    if (!color) return false;
    const [red, green, blue] = [1, 3, 5].map((index) =>
      parseInt(color.slice(index, index + 2), 16),
    ) as [number, number, number];
    return red * 0.299 + green * 0.587 + blue * 0.114 > 150;
  });
  const tones = [
    "bg-steel-solid",
    "bg-inverse",
    "bg-[#8a5a2b]",
    "bg-[#4a5d43]",
  ];
  let failed = $state<string | null>(null);

  /** 滑鼠在卡片上的位置，0 到 1；不在上面時為 null。 */
  let pointer = $state<{ x: number; y: number } | null>(null);
  const TILT = 9;
  function follow(event: PointerEvent & { currentTarget: HTMLElement }) {
    // 觸控沒有「移上去」，點了會卡在浮起來的樣子。
    if (!lift || event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    pointer = {
      x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
      y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)),
    };
  }
</script>

<!-- 外層不動、只轉裡面，滑鼠停在邊緣時才不會一直進出。 -->
<span
  aria-hidden="true"
  class="block"
  onpointermove={follow}
  onpointerleave={() => (pointer = null)}
>
  <span
    class={`card-face relative block aspect-[85.6/54] w-full overflow-hidden rounded-xl ring-1 ring-ink/10 ${pointer ? "lifted" : "shadow-sm"} ${color ? "" : tones[tone % tones.length]}`}
    style:background-color={color}
    style:--tilt-x={pointer ? `${(0.5 - pointer.y) * TILT * 2}deg` : null}
    style:--tilt-y={pointer ? `${(pointer.x - 0.5) * TILT * 2}deg` : null}
    style:--light-x={pointer ? `${pointer.x * 100}%` : null}
    style:--light-y={pointer ? `${pointer.y * 100}%` : null}
  >
    {#if image && failed !== image}
      <img
        src={image}
        alt=""
        draggable="false"
        class="size-full object-cover"
        onerror={() => (failed = image)}
      />
    {:else}
      <span
        class={`absolute inset-0 flex flex-col justify-between p-3 ${dark ? "text-[#1f2933]" : "text-white"}`}
      >
        <span class="flex items-center justify-between gap-2">
          <span class="block size-8 shrink-0"
            ><BankLogo name={institution} fallback="" compact /></span
          >
          <span class="block h-5 w-7 rounded-sm bg-[#d9c48a]"></span>
        </span>
        <span class="block">
          <span class="block truncate text-sm font-semibold">{name}</span>
          <span
            class="block text-caption tabular-nums tracking-widest opacity-80"
            >•••• {last4 ?? "••••"}</span
          >
        </span>
      </span>
    {/if}
    {#if lift}<span class="light absolute inset-0"></span>{/if}
  </span>
</span>

<style>
  .card-face {
    transition:
      transform 180ms ease-out,
      box-shadow 180ms ease-out;
  }
  .lifted {
    box-shadow:
      0 14px 24px -8px rgb(31 41 51 / 0.38),
      0 4px 8px -4px rgb(31 41 51 / 0.25);
    transform: perspective(700px) translateY(-5px) rotateX(var(--tilt-x))
      rotateY(var(--tilt-y)) scale(1.03);
  }
  .light {
    background: radial-gradient(
      circle at var(--light-x, 50%) var(--light-y, 50%),
      rgb(255 255 255 / 0.32),
      transparent 60%
    );
    opacity: 0;
    transition: opacity 180ms ease-out;
  }
  .lifted .light {
    opacity: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    .lifted {
      transform: none;
    }
  }
</style>
