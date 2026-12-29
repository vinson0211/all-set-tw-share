<script lang="ts">
  import type { InvestmentPerformance } from "@taiwan-fin-hub/shared";
  import {
    formatInvestmentCurrency,
    formatUnrealizedPnlPercent,
    pnlClass,
  } from "../model/investment-display";

  let { performance }: { performance: InvestmentPerformance } = $props();
</script>

<span class={`tabular-nums ${pnlClass(performance.pnl)}`}
  >{performance.estimated ? "約 " : ""}{performance.pnl > 0
    ? "+"
    : ""}{formatInvestmentCurrency(performance.pnl)}{formatUnrealizedPnlPercent(
    {
      costBasis: performance.cost,
      unrealizedPnl: performance.pnl,
    },
  )}</span
>
