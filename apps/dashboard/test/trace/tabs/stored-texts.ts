import * as DateTime from "effect/DateTime";
import * as Rec from "effect/Record";
import * as Str from "effect/String";

import { keysOf } from "#dashboard/flag-config/drafts/stored/browser-drafts.ts";
import { readDraft } from "#dashboard/flag-config/drafts/stored/draft-text.ts";

import { hear, newPage, seenIn } from "./tab-page.ts";

/** The texts that the browser keeps. */
export interface Browser {
  readonly stored: Readonly<Record<string, string>>;
}

const readAt = DateTime.makeUnsafe("2026-01-03T00:00:00Z");

/** The texts that the browser keeps for a person, by their places. */
export const textsFor = ({ stored }: Browser, person: string) =>
  Rec.mapKeys(
    Rec.filter(stored, (_text, key) => Str.startsWith(keysOf(person).own)(key)),
    (key) => Str.slice(keysOf(person).own.length)(key)
  );

/** The drafts that the browser keeps for a person, by their places. */
export const storedFor = (browser: Browser, person: string) =>
  Rec.getSomes(
    Rec.map(textsFor(browser, person), (text) => readDraft(text, readAt))
  );

/** How the browser says that a flag is gone. */
export const goneMark = '"isMissing":true';

/** Whether the browser says that the flag of this person is gone. */
export const isMarked = (browser: Browser, person: string) =>
  Rec.some(textsFor(browser, person), Str.includes(goneMark));

/** What the browser keeps for a person, as their next page would show it. */
export const keptFor = (browser: Browser, person: string) =>
  seenIn(hear(newPage(person), storedFor(browser, person)));
