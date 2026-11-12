<script>
  // The command palette (spec §6.3): Ctrl+K or ⌘K, type to filter, arrows to move, Enter to run,
  // Escape to close. Pages navigate; theme actions save the preference and reload; sign out posts
  // the same form as the sidebar button. Everything it lists comes from the server, already
  // filtered by permission.
  let { entries = [], csrf = '' } = $props();

  let open = $state(false);
  let query = $state('');
  let active = $state(0);
  let input = $state();
  let dialog = $state();

  const score = (entry, words) => {
    const text = `${entry.label} ${entry.hint ?? ''}`.toLowerCase();
    let total = 0;
    for (const word of words) {
      const at = text.indexOf(word);
      if (at < 0) return -1;
      total += at === 0 ? 3 : text[at - 1] === ' ' ? 2 : 1;
    }
    return total;
  };

  let results = $derived.by(() => {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const filtered = words.length
      ? entries.map((entry) => [entry, score(entry, words)]).filter(([, value]) => value >= 0).sort((a, b) => b[1] - a[1]).map(([entry]) => entry)
      : entries;
    return filtered.slice(0, 12);
  });

  function show() {
    open = true;
    query = '';
    active = 0;
    dialog?.showModal();
    queueMicrotask(() => input?.focus());
  }
  function hide() {
    open = false;
    dialog?.close();
  }

  async function run(entry) {
    if (!entry) return;
    if (entry.href) { location.href = entry.href; return; }
    if (entry.theme) {
      await fetch('/admin/api/console/preferences', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({ theme: entry.theme })
      });
      location.reload();
      return;
    }
    if (entry.signOut) document.getElementById('sign-out-form')?.requestSubmit();
  }

  function onKeys(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      open ? hide() : show();
    }
  }

  function onListKeys(event) {
    if (event.key === 'ArrowDown') { event.preventDefault(); active = Math.min(active + 1, results.length - 1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); active = Math.max(active - 1, 0); }
    else if (event.key === 'Enter') { event.preventDefault(); run(results[active]); }
  }

  $effect(() => { query; active = 0; });
</script>

<svelte:window onkeydown={onKeys} />

<button class="ghost palette-open" type="button" aria-haspopup="dialog" onclick={show}>
  Search<span class="palette-more"> and commands</span> <kbd aria-hidden="true">Ctrl K</kbd>
</button>

<dialog class="palette" bind:this={dialog} aria-label="Command palette" onclose={() => (open = false)}>
  <input
    bind:this={input}
    bind:value={query}
    onkeydown={onListKeys}
    type="search"
    placeholder="Go to a page or run a command"
    aria-label="Search pages and commands"
    aria-controls="palette-results"
    aria-activedescendant={results[active] ? `palette-${active}` : undefined}
    role="combobox"
    aria-expanded="true"
    autocomplete="off"
  />
  <ul id="palette-results" role="listbox" aria-label="Results">
    {#each results as entry, index}
      <li
        id={`palette-${index}`}
        role="option"
        aria-selected={index === active}
        class:active={index === active}
        onclick={() => run(entry)}
        onmousemove={() => (active = index)}
      >
        <span>{entry.label}</span><small>{entry.kind === 'action' ? 'Action' : 'Page'} · {entry.hint}</small>
      </li>
    {:else}
      <li class="empty" role="option" aria-selected="false">Nothing matches “{query}”.</li>
    {/each}
  </ul>
  <p class="hint">↑ ↓ to move · Enter to open · Esc to close</p>
</dialog>

<style>
  .palette {
    width: min(36rem, calc(100% - 2rem));
    margin: 10vh auto auto;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
    color: var(--ink);
  }
  .palette::backdrop { background: rgba(0, 0, 0, .55); }
  input {
    width: 100%;
    border: 0;
    border-bottom: 1px solid var(--line);
    border-radius: 12px 12px 0 0;
    padding: .9rem 1rem;
    font-size: 1rem;
  }
  ul { list-style: none; margin: 0; padding: .4rem; max-height: 60vh; overflow-y: auto; }
  li { display: flex; justify-content: space-between; gap: 1rem; padding: .55rem .7rem; border-radius: 8px; cursor: pointer; }
  li.active { background: var(--accent); color: var(--accent-ink); }
  li.active small { color: inherit; }
  li small { color: var(--muted); white-space: nowrap; }
  li.empty { color: var(--muted); cursor: default; }
  .hint { margin: 0; padding: .5rem 1rem .7rem; color: var(--muted); font-size: .8rem; }
</style>
