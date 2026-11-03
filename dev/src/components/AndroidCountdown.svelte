<script lang="ts">
  // Keep Android Open: the creator site's header ticker as a bento tile. Same deadline, same
  // sentence and the same link (astro/src/lib/site-chrome.ts); the countdown ticks once a minute
  // and the tile removes itself once the date has passed.
  import { onMount } from 'svelte';

  let { deadline }: { deadline: string } = $props();

  let parts = $state<Array<[number, string]> | null>(null);
  let passed = $state(false);

  const split = (ms: number): Array<[number, string]> => {
    const minutes = Math.floor(ms / 60000);
    return [
      [Math.floor(minutes / 1440), 'days'],
      [Math.floor((minutes % 1440) / 60), 'hours'],
      [minutes % 60, 'min']
    ];
  };

  onMount(() => {
    const end = Date.parse(deadline);
    const update = () => {
      const left = end - Date.now();
      passed = left <= 0;
      parts = passed ? null : split(left);
    };
    update();
    const tick = setInterval(update, 60000);
    return () => clearInterval(tick);
  });
</script>

{#if !passed}
  <p class="bento-eyebrow !text-amber" translate="no">Keep Android Open</p>
  <p class="text-sm text-muted">Android will become a locked-down platform in</p>
  <p class="mt-3 flex items-end gap-4" aria-live="off">
    {#each parts ?? [[0, 'days'], [0, 'hours'], [0, 'min']] as [value, unit] (unit)}
      <span class="grid">
        <span class={['font-mono text-3xl font-bold tabular-nums', parts ? 'text-ink' : 'text-line']}>{parts ? value : '--'}</span>
        <span class="text-xs tracking-wider text-muted uppercase">{unit}</span>
      </span>
    {/each}
  </p>
  <a class="link mt-auto pt-4 text-sm" href="https://keepandroidopen.org/" rel="noopener" target="_blank" translate="no">keepandroidopen.org ↗</a>
{/if}
