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

import { AccessTable } from "#dashboard/assistants/components/access/table.ts";
import { FlagTable } from "#dashboard/flags/components/flag-table.ts";
import { SettingsList } from "#dashboard/projects/components/settings-list.ts";
import { MemberTable } from "#dashboard/projects/members/member-table.ts";
import { AppRoute, preferencesAddress } from "#dashboard/routes.ts";
import { SegmentTable } from "#dashboard/segments/list/segment-table.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import { UserTable } from "#dashboard/users/components/user-table.ts";

import { kiosk, personOf, production } from "./kiosk.ts";
import { assistantOf, tokenOf } from "./louver/access.ts";
import { segmentOf } from "./louver/segments/known.ts";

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

const longestSettings = Arr.makeBy(50, (index) => ({
  cells: ["Client", "Jan 1, 2026"] as const,
  key: String(index),
  label: production.name,
  note: "ends in x7Qa",
  title: production.name,
}));

const longestAccess = {
  assistants: {
    ...longestUsers,
    question: { kind: "assistants" as const, query: "" },
    rows: Arr.makeBy(50, (index) => ({
      ...assistantOf(index + 1),
      label: `Assistant ${index + 1}`,
    })),
  },
  tokens: {
    ...longestUsers,
    question: { kind: "tokens" as const, query: "" },
    rows: Arr.makeBy(50, (index) => ({
      ...tokenOf(index + 1),
      label: `Token ${index + 1}`,
    })),
  },
};

const LongestList = Html.component({
  message: Pressed,
  model: Schema.Struct({}),
  name: "EndOfList",
  props: Schema.Struct({
    language: Schema.Literals(["de", "en"]),
    of: Schema.Literals([
      "assistants",
      "attributes",
      "flags",
      "members",
      "sdkKeys",
      "segments",
      "tokens",
      "users",
    ]),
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

    if (html.props.of === "sdkKeys" || html.props.of === "attributes") {
      return SettingsList(html, {
        onEmit: { PressedDelete: () => pressed, WantedMore: () => pressed },
        props: {
          answer: "answered",
          canDelete: true,
          columns: ["Name", "Kind", "Created"],
          labelledBy: "",
          page: longestUsers,
          part: html.props.of,
          route: AppRoute.Settings({
            params: { projectKey: kiosk.key },
            search: {},
          }),
          rows: longestSettings,
        },
      });
    }

    if (html.props.of === "assistants" || html.props.of === "tokens") {
      return AccessTable(html, {
        ...shared,
        kind: html.props.of,
        labelledBy: "",
        onChange: () => pressed,
        onRemove: () => pressed,
        page: longestAccess[html.props.of],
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

/** A table whose list has more rows than a page can get. */
export const EndOfList = Component.provide(LongestList, [
  {
    props: ({ language }) => ({ language, timeZone: "UTC" }),
    provider: Texts,
  },
]).pipe(Component.provide(SaveCookie.layer(preferencesAddress)));
