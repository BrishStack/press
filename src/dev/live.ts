/**
 * The script that a page gets from `bspress dev`, and never from `bspress build`. Vite's client loads the page again,
 * and this keeps the scroll place, also over a page that was too short for it: one with a problem, or a guide that was
 * half saved. `version` tells the server which site the page is from, in case that changed before the page listened.
 */
export const live = (version: number): string => `<script type="module">
import { createHotContext } from '/@vite/client';
const hot = createHotContext('/@press');
const key = 'press-place ' + location.pathname;
const wanted = sessionStorage.getItem(key);
sessionStorage.removeItem(key);
let reached;
if (wanted !== null) {
  const back = () => {
    scrollTo({ top: wanted, behavior: 'instant' });
    reached = scrollY;
  };
  back();
  // Once more after the browser went to the section in the address, or to the place of a page with a problem.
  addEventListener('DOMContentLoaded', () => requestAnimationFrame(back));
}
hot.on('vite:beforeFullReload', () => {
  sessionStorage.setItem(key, scrollY === reached ? wanted : scrollY);
});
hot.send('press:shown', ${version});
</script>
`;
