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

const timers = new WeakMap<Element, () => void>();
/** Says on a button for two seconds that it is done. */
function tell(button: Element, label: Element, done: string): void {
  timers.get(button)?.();
  const [text, name] = [label.textContent, button.getAttribute('aria-label')];
  const show = (text: string | null, name: string | null) => {
    label.textContent = text;
    if (name) button.setAttribute('aria-label', name);
  };
  show(done, name && done);
  const timer = setTimeout(show, 2000, text, name);
  timers.set(button, () => {
    clearTimeout(timer);
    show(text, name);
  });
}

/** Copies the guide as Markdown. Where that is not allowed, it opens it. */
export function page(): void {
  const button = document.querySelector<HTMLElement>('[data-copy-page]');
  button?.addEventListener('click', async () => {
    const { copied } = document.querySelector<HTMLElement>('template[data-copy]')!.dataset;
    const from = button.dataset.copyPage!;
    const type = 'text/plain';
    try {
      // Safari only takes a text that was promised during the click.
      const text = fetch(from).then(async (answer) => {
        if (!answer.ok) throw answer.status;
        return new Blob([await answer.text()], { type });
      });
      await navigator.clipboard.write([new ClipboardItem({ [type]: text })]);
    } catch {
      location.assign(from);
      return;
    }
    say(copied!);
    tell(button, button, copied!);
  });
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
      if (done) tell(button, label, copied!);
    });
    caption.append(button);
  }
}
