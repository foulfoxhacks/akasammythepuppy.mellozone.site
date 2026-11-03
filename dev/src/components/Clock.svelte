<script lang="ts">
  // A live clock for a bento tile: the visitor's own time when no timeZone is given, otherwise
  // the time in that zone. The build cannot know the visitor's time, so the server-rendered tile
  // shows a placeholder until the island starts.
  import { onMount } from 'svelte';

  let { timeZone = undefined }: { timeZone?: string } = $props();

  let now = $state<Date | null>(null);
  let zone = $state(timeZone ?? '');

  // The day period (AM/PM) is set small beside the digits, so a narrow tile never wraps the time.
  const time = (date: Date) => {
    const parts = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone }).formatToParts(date);
    const period = parts.find((part) => part.type === 'dayPeriod')?.value ?? '';
    const digits = parts.filter((part) => part.type !== 'dayPeriod').map((part) => part.value).join('').trim();
    return { digits, period };
  };
  const day = (date: Date) => new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone }).format(date);

  onMount(() => {
    zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    now = new Date();
    const tick = setInterval(() => (now = new Date()), 1000);
    return () => clearInterval(tick);
  });
</script>

<div class="flex flex-1 flex-col justify-end">
  {#if now}
    <p class="text-sm text-muted">{day(now)}</p>
    {@const shown = time(now)}
    <p class="mt-1 whitespace-nowrap"><time class="font-mono text-2xl font-bold tabular-nums" datetime={now.toISOString()}>{shown.digits}</time>{#if shown.period}<span class="ml-1 text-xs font-bold text-muted">{shown.period}</span>{/if}</p>
    <p class="mt-1 flex items-center gap-2 text-xs text-muted">
      {#if !timeZone}
        <span aria-hidden="true" class="relative flex size-2">
          <span class="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
          <span class="relative inline-flex size-2 rounded-full bg-emerald-400"></span>
        </span>
      {/if}
      {zone.replace(/_/g, ' ')}
    </p>
  {:else}
    <div aria-hidden="true" class="grid gap-2">
      <span class="h-3 w-24 rounded bg-line"></span>
      <span class="h-7 w-32 rounded bg-line"></span>
      <span class="h-3 w-20 rounded bg-line"></span>
    </div>
    <noscript><p class="text-sm text-muted">{timeZone ? timeZone.replace(/_/g, ' ') : 'Needs JavaScript'}</p></noscript>
  {/if}
</div>
