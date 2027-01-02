import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Struct from "effect/Struct";

import { DeleteFlag } from "#dashboard/flags/details/delete-flag.ts";
import { FlagView } from "#dashboard/flags/flag-view/flag-view.ts";
import { FindOptions } from "#dashboard/projects/queries/flags/find-options.ts";
import { GetFlag } from "#dashboard/projects/queries/flags/get-flag.ts";
import { AppRoute } from "#dashboard/routes.ts";

import { itemPage } from "./item/item-page.ts";

/** The page of the flag in the address. */
export const FlagPage = itemPage({
  alsoStale: [FindOptions],
  deleteText: (i18n) => i18n.text("deleteFlag.open"),
  item: FlagOverviewSchema,
  itemOf: (answer) =>
    Predicate.isTagged(answer, "Flag")
      ? Option.some(answer.flag)
      : Option.none(),
  keyOf: ({ params }) => params.flagKey,
  name: "FlagPage",
  query: GetFlag,
  question: (html, { onEmit, props }) =>
    DeleteFlag(html, {
      onEmit,
      props: {
        ...Struct.pick(props, ["environments", "isOpen"]),
        flag: props.item,
      },
    }),
  route: AppRoute.subset(["Flag"]),
  texts: (i18n) => ({
    lead: i18n.text("flags.noEnvironment.lead"),
    listTitle: i18n.text("flags.title"),
    title: i18n.text("flag.title"),
  }),
  view: (html, { props: { item, ...props }, slots }) =>
    FlagView(html, { props: { ...props, flag: item }, slots }),
});
