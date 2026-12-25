/** Where the choice of light, dark or device is kept. */
export const KEY = 'press-theme';

/**
 * The one script that stands in the page itself, before anything shows: so the wrong theme is never seen. It also says
 * that scripts run (`data-js`), and takes that back when the other script did not arrive.
 */
export const START = `(()=>{let d=document.documentElement,t;try{t=localStorage.getItem("${KEY}")}catch{}t=t=="light"||t=="dark"?t:"device";d.classList.add(t);d.dataset.theme=t;d.dataset.js="";addEventListener("load",()=>{d.dataset.js||delete d.dataset.js})})()`;
