// Copy buttons for command blocks (src/components/CodeBlock.astro) and for code in Markdown
// (.prose pre). The button is hidden until this runs, so it never appears where it cannot work.
// The copied text is the code exactly as written, without line numbers.

const DONE_MS = 1800;

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function wire(button: HTMLButtonElement, source: HTMLElement) {
  button.hidden = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  button.addEventListener('click', async () => {
    const ok = await copy((source.textContent ?? '').replace(/\n$/, ''));
    button.textContent = ok ? 'Copied' : 'Select and copy';
    button.dataset.state = ok ? 'done' : 'failed';
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.textContent = 'Copy';
      delete button.dataset.state;
    }, DONE_MS);
  });
}

let done = false;
export function setupCopy() {
  if (done || !navigator.clipboard) return;
  done = true;
  for (const block of document.querySelectorAll<HTMLElement>('[data-code]')) {
    const button = block.querySelector<HTMLButtonElement>('[data-copy]');
    const code = block.querySelector<HTMLElement>('code');
    if (button && code) wire(button, code);
  }
  // Markdown code: give each block the same button, placed in a wrapper so it does not scroll away.
  for (const pre of document.querySelectorAll<HTMLElement>('.prose pre')) {
    if (pre.closest('[data-code]')) continue;
    const wrapper = document.createElement('div');
    wrapper.className = 'prose-code';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'prose-copy';
    button.textContent = 'Copy';
    pre.replaceWith(wrapper);
    wrapper.append(button, pre);
    wire(button, pre.querySelector('code') ?? pre);
  }
}
