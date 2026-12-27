import type { Page } from "@playwright/test";
import * as Formatter from "effect/Formatter";

/** What the page put into the history of the browser, as text. */
export const readHistory = async (page: Page) =>
  Formatter.format(await page.evaluate<unknown>(() => history.state));
