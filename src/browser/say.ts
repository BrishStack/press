let clear: ReturnType<typeof setTimeout> | undefined;

/** Tells screen readers what happened. The same words are told again, too. */
export function say(text: string): void {
  const place = document.querySelector('[data-said]');
  if (!place) return;
  place.textContent = '';
  clearTimeout(clear);
  // A change right after another is not noticed.
  clear = setTimeout(() => (place.textContent = text), 50);
}
