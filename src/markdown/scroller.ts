/** What makes a box that scrolls sideways reachable by keyboard. The script takes it off where nothing scrolls. */
export const scroller = (name: string) => ` tabindex="0" role="group" aria-label="${name}"`;
