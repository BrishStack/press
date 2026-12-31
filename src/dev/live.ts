/**
 * The script that a page gets from `bspress dev`, and never from `bspress build`. Vite's client loads the page again,
 * and this keeps the scroll place, also over a page that was too short for it: one with a problem, or a guide that was
 * half saved. `version` tells the server which site the page is from, in case that changed before the page listened.
 */
export const live = (version: number): string => `<script type="module">
import { createHotContext } from '/@vite/client';
const hot = createHotContext('/@press');
const key = 'press-place ' + location.pathname;
// Only for a reload: a reader who left before it came may be back through a link to a section.
const saved = performance.getEntriesByType('navigation')[0]?.type === 'reload' ? sessionStorage.getItem(key) : null;
sessionStorage.removeItem(key);
let [wanted, section] = saved?.split('#') ?? [];
let reached;
const address = (hash) => history.replaceState(history.state, '', location.pathname + location.search + hash);
if (saved !== null) {
  const back = () => {
    scrollTo({ top: wanted, behavior: 'instant' });
    reached = scrollY;
  };
  back();
  // Again after the browser went to the place of a page with a problem.
  addEventListener('DOMContentLoaded', () => requestAnimationFrame(back));
  if (section) addEventListener('load', () => setTimeout(() => {
    address('#' + section);
    section = '';
    dispatchEvent(new Event('hashchange'));
  }));
}
hot.on('vite:beforeFullReload', () => {
  const hash = location.hash || (section ? '#' + section : '');
  sessionStorage.setItem(key, (scrollY === reached ? wanted : scrollY) + hash);
  // Without the section in the address: WebKit goes there at some time after the page has loaded.
  if (hash) address('');
});
hot.send('press:shown', ${version});
</script>
`;
