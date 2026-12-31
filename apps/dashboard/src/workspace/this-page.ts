/** The window of the page that this code belongs to, or `null` after the person has left the page. Safari can still run the code then, and `globalThis` is already the next page. */
export const thisPage = () => document.defaultView;
