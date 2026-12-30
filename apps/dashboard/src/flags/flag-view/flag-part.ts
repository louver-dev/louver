import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { AppRoute } from "#dashboard/routes.ts";

/** The parts of the page of a flag that a person can switch between. */
export const FlagPartSchema = Schema.Literals(["rules", "variants", "history"]);

/** What the address has for each part. The rules are there without a word for them. */
export const partSearch = {
  history: { view: "history" },
  rules: {},
  variants: { view: "variants" },
} as const;

/** The part that an address asks for. */
export const partOf = ({
  view,
}: {
  readonly view?: "history" | "variants" | undefined;
}) => view ?? "rules";

/** The rules of the same flag in the same environment. */
export const rulesRoute = ({
  params,
  search,
}: ReturnType<typeof AppRoute.Flag>) =>
  AppRoute.Flag({ params, search: Struct.pick(search, ["env"]) });
