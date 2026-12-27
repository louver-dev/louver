import type { Page } from "@playwright/test";
import * as Formatter from "effect/Formatter";

/** What the page put into the history of the browser, as text. */
export const readHistory = async (page: Pick<Page, "evaluate">) =>
  Formatter.format(await page.evaluate<unknown>(() => history.state));

/** The HTML of the page, and what it put into the history of the browser. */
export const readTraces = async (page: Pick<Page, "content" | "evaluate">) =>
  `${await page.content()}${await readHistory(page)}`;
