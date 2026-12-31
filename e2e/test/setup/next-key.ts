/** The key that goes to the next control of a page. Safari on a Mac leaves out links and checkboxes without Alt. */
export const nextKey = (browserName: string) =>
  browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
