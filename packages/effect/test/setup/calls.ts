import type { DeletedUser } from "@louver/core/change/delete-user";
import type { ServeOptions } from "@louver/core/change/serve";
import type { FlagDefinition } from "@louver/core/definition";
import type { SavedFlag, SavedSdkKey, SavedSegment } from "@louver/core/saved";
import { Flag } from "@louver/effect";
import * as Schema from "effect/Schema";

import { checkout } from "./app.ts";

const theme = Flag.oneOf("theme", {
  default: "light",
  values: ["light", "dark"],
});

const testers = { negate: false, segment: "testers", type: "segment" } as const;

/** The functions of a person that both packages have. */
export interface People<Result> {
  readonly changeFlag: (
    flag: FlagDefinition<unknown>,
    edit: (flag: SavedFlag) => SavedFlag
  ) => Result;
  readonly changeSegment: (
    key: string,
    edit: (segment: SavedSegment) => SavedSegment
  ) => Result;
  readonly createSdkKey: (key: Pick<SavedSdkKey, "kind" | "name">) => Result;
  readonly deleteFlag: (flag: string) => Result;
  readonly deleteSdkKey: (id: string) => Result;
  readonly deleteSegment: (key: string) => Result;
  readonly deleteUser: (
    key: string,
    options?: Partial<Omit<DeletedUser, "key">>
  ) => Result;
  readonly serve: (
    flag: typeof theme,
    value: "dark" | "light",
    options?: ServeOptions
  ) => Result;
  readonly turnOff: (flag: FlagDefinition<unknown>) => Result;
  readonly turnOn: (
    flag: FlagDefinition<boolean>,
    options?: ServeOptions
  ) => Result;
}

const makers = <Result>(people: People<Result>, options: ServeOptions) => ({
  addRule: () =>
    people.changeFlag(checkout, (flag) => ({
      ...flag,
      rules: [
        {
          conditions: [testers],
          id: "testers",
          serve: { type: "variant", variant: "on" },
        },
      ],
      tags: [...flag.tags, "shop"],
    })),
  createSdkKey: () => people.createSdkKey({ kind: "client", name: "Web" }),
  createSegment: () =>
    people.changeSegment("testers", (segment) => ({
      ...segment,
      included: [{ keys: ["ada"], kind: "user" }],
    })),
  deleteAttribute: () => people.deleteUser("ada", { attributes: ["friend"] }),
  deleteFlag: () => people.deleteFlag("checkout"),
  deleteSegment: () => people.deleteSegment("testers"),
  deleteUnknownKey: () => people.deleteSdkKey("unknown"),
  deleteUser: () => people.deleteUser("ada"),
  serve: () => people.serve(theme, "dark", options),
  turnOff: () => people.turnOff(checkout),
  turnOn: () => people.turnOn(checkout, options),
});

const Options = Schema.Struct({
  percent: Schema.optionalKey(Schema.Literals([0, 20, 100, 200])),
  replace: Schema.optionalKey(Schema.Boolean),
  users: Schema.optionalKey(
    Schema.Literals(["ada", "grace"]).pipe(Schema.Array)
  ),
  where: Schema.optionalKey(
    Schema.Struct({ friend: Schema.optionalKey(Schema.Literals(["ada"])) })
  ),
});

/** One call of a person, with everything that can go wrong in it. */
export const Call = Schema.Struct({
  options: Options,
  role: Schema.Literals(["admin", "editor", "viewer"]),
  what: Schema.Literals([
    "addRule",
    "createSdkKey",
    "createSegment",
    "deleteAttribute",
    "deleteFlag",
    "deleteSegment",
    "deleteUnknownKey",
    "deleteUser",
    "serve",
    "turnOff",
    "turnOn",
  ]),
});

/** Makes the call. `@louver/js` and `@louver/effect` have the same functions, so it works with both. */
export const runCall = <Result>(
  people: People<Result>,
  { options, what }: Pick<typeof Call.Type, "options" | "what">
) => makers(people, options)[what]();
