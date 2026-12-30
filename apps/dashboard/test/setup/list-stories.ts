import { mostRows } from "@louver/contracts/flag/list/answer";
import { pageOf } from "@louver/contracts/flag/list/page";
import type { FlagQuestion } from "@louver/contracts/flag/list/question";
import { createdAt, flagOf } from "@louver/contracts/test-overview";
import { SaveCookie } from "@louver/i18n/save-cookie";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import {
  MenuChangeSchema,
  changedMenus,
  closedMenus,
} from "#dashboard/components/filters/filter-menus.ts";
import { FlagTable } from "#dashboard/flags/components/flag-table.ts";
import { preferencesAddress } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { kiosk, production } from "./kiosk.ts";

const question: FlagQuestion = {
  environmentId: production.id,
  group: "auto",
  language: "en",
  maintainer: [],
  projectId: kiosk.id,
  query: "",
  sort: ["", "name"],
  state: [],
  tag: [],
};

const Pressed = UiSchema.TaggedEnum({ PressedAny: {} });
const pressed = Pressed.PressedAny();

const longestPage = {
  ...pageOf(
    { flags: Arr.makeBy(50, (index) => flagOf(index + 1)), names: new Map() },
    { ...question, rows: 50 }
  ),
  asked: mostRows,
  count: 7000,
  digest: "",
  question,
  version: "",
};

const LongestTable = Html.component({
  message: Pressed,
  model: Schema.Struct({}),
  name: "EndOfList",
  props: Schema.Struct({ language: Schema.Literals(["de", "en"]) }),
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: { PressedAny: (state) => state.model },
  view: (html) =>
    html.div.children(
      FlagTable(html, {
        environmentName: production.name,
        firstNew: 1,
        hasDraft: () => false,
        hrefOf: String,
        i18n: html.reads.i18n,
        now: createdAt,
        onFocus: () => pressed,
        onMore: pressed,
        onSort: () => pressed,
        page: longestPage,
      })
    ),
});

/** A table whose list has more flags than a page can get. */
export const EndOfList = Component.provide(LongestTable, [
  {
    props: ({ language }) => ({ language, timeZone: "UTC" }),
    provider: Texts,
  },
]).pipe(Component.provide(SaveCookie.layer(preferencesAddress)));

/** What the person looks for in each filter after these changes. */
export const looksAfter = (
  changes: readonly (typeof MenuChangeSchema.Type)[]
) =>
  Arr.reduce(changes, closedMenus, (menus, change) =>
    changedMenus(menus, change)
  ).looks;

/** Any change of the menus. */
export const { cases: menuChanges } = MenuChangeSchema;
