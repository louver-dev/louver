/**
 * One file of the browser app, in base64. A script, a style or an icon is there twice, compressed
 * with Brotli and with gzip. A font is compressed by itself.
 */
export type ClientFile =
  | { readonly br: string; readonly gzip: string }
  | { readonly font: string };

/** The template of all pages, and the files at `/assets/` by name. */
export interface ClientFiles {
  readonly assets: Readonly<Record<string, ClientFile>>;
  readonly template: string;
}

/**
 * The browser app. The plugin from `@louver/dashboard/vite` builds it and puts it here. Without
 * the plugin, the pages have no styles and do nothing in the browser.
 */
export const clientFiles: ClientFiles = {
  assets: {},
  template:
    '<!doctype html><html><head><meta name="app-origin" content=""><meta name="base-path" content=""><meta name="server-error" content=""></head><body><div id="app"><!--app-html--></div><template class="broken" lang="de"><!--broken-de--></template><template class="broken" lang="en"><!--broken-en--></template></body></html>',
};
