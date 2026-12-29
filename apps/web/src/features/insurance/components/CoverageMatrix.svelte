<script lang="ts">
  import {
    INSURANCE_MATRIX_CATEGORIES,
    coverageDetails,
    coverageMatrix,
    type InsurancePolicy,
  } from "@taiwan-fin-hub/shared";

  let { policies }: { policies: InsurancePolicy[] } = $props();
  const matrix = $derived(
    coverageMatrix(policies, INSURANCE_MATRIX_CATEGORIES),
  );
  const details = $derived(
    matrix.members.map((member) => ({
      member,
      groups: coverageDetails(policies, member),
    })),
  );
</script>

<section
  class="min-w-0 max-w-full rounded-xl border border-border bg-card px-4 py-4 md:px-5"
>
  <h2 class="text-sm font-semibold">有哪些保障</h2>
  {#if matrix.members.length === 0}
    <p class="mt-3 text-caption text-subtle">
      登錄保單後會列出每位成員的保障。
    </p>
  {:else}
    <div class="mt-3 max-w-full overflow-x-auto">
      <table class="w-max min-w-full border-collapse text-caption">
        <thead>
          <tr>
            <th class="py-2 pr-3 text-left font-medium text-subtle">成員</th>
            {#each INSURANCE_MATRIX_CATEGORIES as category (category)}
              <th class="px-1 py-2 text-center font-medium text-subtle"
                >{category}</th
              >
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each matrix.members as member (member)}
            <tr class="border-t border-ink/10">
              <th class="py-2.5 pr-3 text-left text-sm font-medium">{member}</th
              >
              {#each INSURANCE_MATRIX_CATEGORIES as category (category)}
                {@const covered = matrix.covered[member]?.[category]}
                <td class="px-1 py-2.5 text-center">
                  <span
                    class={`inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold ${covered ? "bg-moss/15 text-moss" : "bg-ink/5 text-subtle"}`}
                    aria-label={`${member}${category}${covered ? "已有保障" : "尚未看到保障"}`}
                    >{covered ? "有" : "—"}</span
                  >
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <div class="mt-2 border-t border-ink/10">
      {#each details as { member, groups }, index (member)}
        <details
          class="border-b border-ink/10 last:border-b-0"
          open={index === 0}
        >
          <summary class="cursor-pointer py-3 text-sm font-medium"
            >{member === "我的" ? "我的保障" : `${member} 的保障`}</summary
          >
          <dl class="grid gap-3 pb-4">
            {#each groups as group (group.category)}
              <div
                class="grid gap-1 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-3"
              >
                <dt class="text-caption font-semibold text-steel">
                  {group.category}
                </dt>
                <dd class="grid min-w-0 gap-1.5">
                  {#each group.items as item, itemIndex (`${item.policyId}-${itemIndex}`)}
                    <div class="min-w-0 break-words text-sm">
                      {item.coverage ?? "保障內容待補"}
                      <span class="block text-caption text-subtle"
                        >{item.insurer} · {item.name}</span
                      >
                    </div>
                  {/each}
                </dd>
              </div>
            {/each}
          </dl>
        </details>
      {/each}
    </div>
  {/if}
</section>
