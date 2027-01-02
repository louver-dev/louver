import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

type Name = RegExp | string;

const { role } = HtmlLocator;

/** The button with this name. As everywhere here, a text is the whole name, and a pattern can match a part of it. */
export const button = (name: Name) => role("button", { name });

/** The cells of a table with this text. */
export const cell = (name: Name) => role("cell", { name });

/** The heading with this text. */
export const heading = (name: Name) => role("heading", { name });

/** The link with this text. */
export const link = (name: Name) => role("link", { name });

/** The entry of an open menu with this name. */
export const menuItem = (name: Name) => role("menuitem", { name });

/** The cell that names a row of a table. */
export const rowheader = (name: Name) => role("rowheader", { name });
