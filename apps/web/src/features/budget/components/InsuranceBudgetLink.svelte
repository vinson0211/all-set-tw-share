<script lang="ts">
  let {
    name,
    onOpen,
  }: {
    name: string;
    onOpen?: () => void;
  } = $props();
</script>

{#if onOpen && name.includes("保險")}
  <button
    type="button"
    class="shrink-0 text-caption font-medium text-steel hover:text-steel/80"
    onclick={(event) => {
      event.stopPropagation();
      onOpen();
    }}>保單管理 →</button
  >
{/if}
