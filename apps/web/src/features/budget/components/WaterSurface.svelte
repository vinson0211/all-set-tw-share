<script module lang="ts">
  /** 連續波浪；多畫幾個週期，平移一個週期就能無縫循環。 */
  function wave(period: number, count: number, height: number, depth: number) {
    const half = period / 2;
    const middle = height / 2;
    return `M0 ${middle}Q${half / 2} 0 ${half} ${middle}${Array.from(
      { length: count * 2 - 1 },
      (_, index) => `T${half * (index + 2)} ${middle}`,
    ).join("")}V${depth}H0Z`;
  }
  // 固定波長，水面再寬也不會被拉平。
  const LENGTH = 2400;
  const SURFACES = {
    top: {
      front: { period: 80, path: wave(80, 30, 6, 7) },
      back: { period: 120, path: wave(120, 20, 8, 9) },
    },
    // 橫條只有五十幾點高，波長要短才看得出起伏。
    right: {
      front: { period: 30, path: wave(30, 20, 6, 7) },
      back: { period: 40, path: wave(40, 15, 8, 9) },
    },
  };
  const DEEP = { period: 240, path: wave(240, 10, 14, 200) };
</script>

<script lang="ts">
  /**
   * 會輕輕晃動的水，填滿外層；顏色沿用外層文字色。
   * 所有層都不透明地疊好，透明度由外層一次套用，交界處才不會出現深色線。
   */
  let {
    edge,
  }: {
    /** 水面在上緣，或（橫條）在右緣；滿的時候沒有水面。 */
    edge: "top" | "right" | null;
  } = $props();
</script>

{#snippet layer(
  kind: "front" | "back",
  { period, path }: { period: number; path: string },
)}
  <svg
    class={kind}
    width={LENGTH}
    height="9"
    viewBox={`0 0 ${LENGTH} 9`}
    style:--period={`-${period}px`}
  >
    <path fill="currentColor" d={path} />
  </svg>
{/snippet}

<span class="absolute inset-0 bg-current"></span>
<span class="absolute inset-0 overflow-hidden">
  <svg
    class="deep"
    width={LENGTH}
    height="200"
    style:--period={`-${DEEP.period}px`}
  >
    <path d={DEEP.path} />
  </svg>
</span>
{#if edge}
  <span class={`surface ${edge}`}>
    {@render layer("back", SURFACES[edge].back)}
    {@render layer("front", SURFACES[edge].front)}
  </span>
{/if}

<style>
  .surface {
    position: absolute;
    left: 0;
    height: 9px;
    overflow: hidden;
  }
  .top {
    right: 0;
    bottom: calc(100% - 1px);
  }
  /* 把上緣的水面轉 90 度，貼在水的右邊。 */
  .right {
    left: calc(100% - 1px);
    top: 0;
    width: 400px;
    transform-origin: 0 0;
    transform: rotate(90deg) translateY(-9px);
  }
  svg {
    position: absolute;
    left: 0;
    bottom: 0;
    max-width: none;
    animation: drift 7s linear infinite;
  }
  .back {
    opacity: 0.4;
    animation-duration: 13s;
    animation-direction: reverse;
  }
  .front {
    bottom: -2px;
  }
  .deep {
    top: 48%;
    bottom: auto;
    fill: #000;
    opacity: 0.07;
    animation-duration: 18s;
  }
  @keyframes drift {
    to {
      transform: translateX(var(--period));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    svg {
      animation: none;
    }
  }
</style>
