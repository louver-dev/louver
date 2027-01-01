import { pageOf } from "@louver/contracts/flag/list/page";
import type { FlagQuestion } from "@louver/contracts/flag/list/question";
import { mostRows } from "@louver/contracts/list/answer";
import { userRowOf } from "@louver/contracts/list/users/page";
import { segmentPageOf } from "@louver/contracts/segment/list/page";
import { createdAt, flagOf, kioskIds } from "@louver/contracts/test-overview";
import { SaveCookie } from "@louver/i18n/save-cookie";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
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
import { MemberTable } from "#dashboard/projects/members/member-table.ts";
import { SdkKeyTable } from "#dashboard/projects/sdk-keys/sdk-key-table.ts";
import { preferencesAddress } from "#dashboard/routes.ts";
import { SegmentTable } from "#dashboard/segments/list/segment-table.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import { UserTable } from "#dashboard/users/components/user-table.ts";

import { kiosk, personOf, production } from "./kiosk.ts";
import { segmentOf } from "./louver/segments/known.ts";
import { sdkKeyId } from "./louver/settings.ts";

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

const segmentWith = (index: number) => ({
  ...segmentOf(index + 1),
  environments: [],
  uses: [],
});

const Pressed = UiSchema.TaggedEnum({ PressedAny: {} });
const pressed = Pressed.PressedAny();

const longestPage = {
  ...pageOf(
    { items: Arr.makeBy(50, (index) => flagOf(index + 1)), names: new Map() },
    { ...question, rows: 50 }
  ),
  asked: mostRows,
  count: 7000,
  digest: "",
  question,
  version: "",
};

const longestSegments = {
  ...segmentPageOf(
    { names: new Map(), items: Arr.makeBy(50, segmentWith) },
    { ...question, rows: 50 }
  ),
  asked: mostRows,
  count: 7000,
  digest: "",
  question,
  version: "",
};

const longestUsers = {
  asked: mostRows,
  count: 7000,
  digest: "",
  lastOwner: Option.none(),
  question: { language: "en" as const, query: "" },
  rows: Arr.makeBy(50, (index) =>
    userRowOf({ ...personOf(index + 1), canSignIn: true }, [])
  ),
  total: 7000,
};

const longestMembers = {
  ...longestUsers,
  question: { ...longestUsers.question, projectId: kiosk.id },
  rows: Arr.map(longestUsers.rows, ({ email, id, name }) => ({
    id,
    role: Option.some("viewer" as const),
    user: Option.some({ email, name }),
  })),
};

const longestSdkKeys = {
  ...longestUsers,
  question: {
    environmentId: production.id,
    projectId: kiosk.id,
    query: "",
  },
  rows: Arr.makeBy(50, (index) => ({
    createdAt,
    environmentId: production.id,
    id: sdkKeyId(index),
    kind: "client" as const,
    lastCharacters: "x7Qa",
    name: production.name,
  })),
};

const LongestList = Html.component({
  message: Pressed,
  model: Schema.Struct({}),
  name: "EndOfList",
  props: Schema.Struct({
    language: Schema.Literals(["de", "en"]),
    of: Schema.Literals(["flags", "members", "sdkKeys", "segments", "users"]),
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: { PressedAny: (state) => state.model },
  view: (html) => {
    const shared = {
      environmentName: production.name,
      firstNew: 1,
      hasDraft: () => false,
      hrefOf: String,
      i18n: html.reads.i18n,
      now: createdAt,
      onFocus: () => pressed,
      onMore: pressed,
    };

    if (html.props.of === "users") {
      return UserTable(html, {
        ...shared,
        labelledBy: "",
        onPick: () => pressed,
        onToggle: () => pressed,
        openId: kioskIds.lena,
        ownId: kioskIds.lena,
        page: longestUsers,
      });
    }

    if (html.props.of === "members") {
      return MemberTable(html, {
        ...shared,
        controls: {
          isBusy: () => false,
          onPick: () => pressed,
          onRemove: () => pressed,
        },
        labelledBy: "",
        ownRole: Option.none(),
        page: longestMembers,
        userId: kioskIds.lena,
      });
    }

    if (html.props.of === "sdkKeys") {
      return SdkKeyTable(html, {
        ...shared,
        labelledBy: "",
        onDelete: () => pressed,
        page: longestSdkKeys,
      });
    }

    return html.div.children(
      html.props.of === "flags"
        ? FlagTable(html, {
            ...shared,
            onSort: () => pressed,
            page: longestPage,
          })
        : SegmentTable(html, { ...shared, page: longestSegments })
    );
  },
});

/** A table whose list has more flags, members, SDK keys, segments or users than a page can get. */
export const EndOfList = Component.provide(LongestList, [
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
