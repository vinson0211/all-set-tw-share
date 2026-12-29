<script lang="ts">
  /** 水流裡慢慢往前走的水紋，看得出錢往哪個方向去。 */
  let { paths, seed }: { paths: string[]; seed: number } = $props();
  // 每一條的長短、快慢和起點都不同，才不會整排一起動。
  const looks = [
    { gap: 210, seconds: 11 },
    { gap: 260, seconds: 15 },
    { gap: 180, seconds: 10 },
  ];
</script>

<g aria-hidden="true">
  {#each paths as d, index (index)}
    {@const look = looks[(index + seed) % looks.length]!}
    {@const delay = -((index * 3.7 + seed * 2.3) % look.seconds)}
    <!-- 長的淡、短的亮，疊起來兩端就會淡出。 -->
    {#each [90, 60, 30] as length (length)}
      <path
        {d}
        stroke-dasharray={`0 ${(90 - length) / 2} ${length} ${(90 - length) / 2 + look.gap}`}
        style:--loop={`${-(90 + look.gap)}px`}
        style:animation-duration={`${look.seconds}s`}
        style:animation-delay={`${delay}s`}
      />
    {/each}
  {/each}
</g>

<style>
  path {
    fill: none;
    stroke: #fff;
    stroke-width: 1.25;
    opacity: 0.16;
    pointer-events: none;
    animation: run linear infinite;
  }
  @keyframes run {
    to {
      stroke-dashoffset: var(--loop);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    path {
      animation: none;
    }
  }
</style>
