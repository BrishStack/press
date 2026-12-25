import { say } from './say.js';

/** What a block says when it is copied: without the lines that are to be taken out. */
function textOf(pre: Element): string {
  const copy = pre.cloneNode(true) as Element;
  for (const line of copy.querySelectorAll('del')) {
    // With the line end after it.
    const { nextSibling } = line;
    if (nextSibling) nextSibling.textContent = nextSibling.textContent!.replace(/^\n/, '');
    line.remove();
  }
  // A line end would run a command as soon as it is put into a terminal.
  return copy.textContent!.replace(/\n+$/, '');
}

/** Puts a copy button above each block of code. The page has one to take, in its own language. */
export function code(): void {
  const template = document.querySelector<HTMLTemplateElement>('template[data-copy]');
  if (!template) return;
  for (const caption of document.querySelectorAll('.guide .code > .caption')) {
    const pre = caption.parentElement!.querySelector('pre')!;
    const button = (template.content.cloneNode(true) as DocumentFragment).querySelector('button')!;
    const label = button.querySelector('span:last-child')!;
    const copy = label.textContent!;
    // Many buttons say the same: which block it is comes after.
    const name = `${copy}: ${[...caption.querySelectorAll(':scope > :not(.checked)')].map((part) => part.textContent).join(' ')}`;
    button.setAttribute('aria-label', name);
    let timer: ReturnType<typeof setTimeout> | undefined;
    button.addEventListener('click', async () => {
      const { copied, notCopied } = template.dataset;
      let done = true;
      try {
        await navigator.clipboard.writeText(textOf(pre));
      } catch {
        // Not allowed, or no safe connection: ready for the keys that copy.
        done = false;
        getSelection()?.selectAllChildren(pre);
      }
      say(done ? copied! : notCopied!);
      if (!done) return;
      label.textContent = copied!;
      button.setAttribute('aria-label', copied!);
      clearTimeout(timer);
      timer = setTimeout(() => {
        label.textContent = copy;
        button.setAttribute('aria-label', name);
      }, 2000);
    });
    caption.append(button);
  }
}
