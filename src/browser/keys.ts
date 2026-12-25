/**
 * Whether this is Ctrl+K or Cmd+K. With Caps Lock its letter is a capital, and on a keyboard for other letters, such as
 * ক, only the place of the key says it.
 */
export const isCommandK = ({ key, code, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): boolean =>
  (ctrlKey || metaKey) && !altKey && !shiftKey && (/^k$/i.test(key) || (code === 'KeyK' && !/[a-z]/i.test(key)));
