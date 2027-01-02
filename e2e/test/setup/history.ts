import type { Page } from "@playwright/test";
import * as Formatter from "effect/Formatter";
import * as Schema from "effect/Schema";

/** What the page put into the history of the browser, as text. */
export const readHistory = async (page: Pick<Page, "evaluate">) =>
  Formatter.format(await page.evaluate<unknown>(() => history.state));

/** The HTML of the page, and what it put into the history of the browser. */
export const readTraces = async (page: Pick<Page, "content" | "evaluate">) =>
  `${await page.content()}${await readHistory(page)}`;

const encode = Schema.encodePromise(Schema.fromJsonString(Schema.Unknown));

/** Everything that the browser keeps of the page, as text: its entry in the history, the storages, the cookies and the names of its caches. */
export const keptByBrowser = async (
  page: Pick<Page, "context" | "evaluate">
) => {
  const inTab = await page.evaluate(async () => {
    const lastPage: unknown = history.state;

    const items = Array.from(
      { length: sessionStorage.length },
      (_item, index) => {
        const key = sessionStorage.key(index) ?? "";

        return [key, sessionStorage.getItem(key)];
      }
    );

    return [lastPage, items, await caches.keys()];
  });

  const shared = await page.context().storageState({ indexedDB: true });

  return await encode([inTab, shared]);
};
