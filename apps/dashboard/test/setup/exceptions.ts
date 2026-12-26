import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";

import { targetsOf } from "../../src/flag-config/targets/lists.ts";
import { idOfTarget } from "../../src/flag-config/targets/targets.ts";
import { AddedTargetsSchema, RemovedTargetSchema } from "./flag-config.ts";
import type { PersonSchema } from "./flag-config.ts";

/** A flag that is on, without rules and exceptions. */
export const withoutExceptions = {
  fallthrough: { type: "variant", variant: "off" },
  offVariant: "off",
  on: true,
  rules: [],
  targets: [],
} satisfies FlagConfig;

/** The exceptions that apply to a person, in the order in which Louver looks at them. */
export const ownTargets = (
  config: Pick<FlagConfig, "targets">,
  { organization, user }: typeof PersonSchema.Type
) =>
  Arr.filter(targetsOf(config), ({ key, kind }) =>
    Option.contains(kind === "user" ? user : organization, key)
  );

/** Exceptions of one kind that all get the same variant. */
export const listOf = (
  kind: string,
  variant: string,
  ...members: string[]
) => ({
  kind,
  variant,
  keys: members,
});

const keys = ["ann", "bob", "cem"] as const;
const sixTargets = Arr.cartesian(["organization", "user"], keys);

/** Everybody whom the exceptions of `withPlaces` can name. */
export const everybody = Arr.map(
  Arr.cartesian(keys, keys),
  ([organization, user]) =>
    ({
      hasAttributes: false,
      organization: Option.some(organization),
      user: Option.some(user),
    }) satisfies typeof PersonSchema.Type
);

/** The exception that decides for each person, or nothing. */
export const deciders = (
  config: Pick<FlagConfig, "targets">,
  people: readonly (typeof PersonSchema.Type)[] = everybody
) =>
  Arr.map(people, (person) =>
    Option.map(Arr.head(ownTargets(config, person)), idOfTarget)
  );

/** New exceptions for users. */
export const AddedUsersSchema = AddedTargetsSchema.mapFields((fields) => ({
  ...fields,
  kind: Schema.Literal("user"),
}));

/** An exception for a user that goes away. */
export const RemovedUserSchema = RemovedTargetSchema.mapFields((fields) => ({
  ...fields,
  kind: Schema.Literal("user"),
}));

/** A place and a variant for each of six exceptions. Place 0 leaves one out. */
export const TargetPlacesSchema = Schema.Array(
  Schema.Struct({
    place: Schema.Int.check(Schema.isBetween({ maximum: 9, minimum: 0 })),
    variant: AddedTargetsSchema.fields.variant,
  })
).check(Schema.isMinLength(6));

/** A configuration that has only the exceptions of `places`, in their order. */
export const withPlaces = (places: typeof TargetPlacesSchema.Type) => {
  const targets = Arr.zipWith(
    sixTargets,
    places,
    ([kind, key], { place, variant }) => ({ key, kind, place, variant })
  );

  const placed = Arr.filter(targets, ({ place }) => place > 0);

  return {
    ...withoutExceptions,
    targets: Arr.map(
      Arr.sortWith(placed, ({ place }) => place, Order.Number),
      ({ key, kind, variant }) => ({ keys: [key], kind, variant })
    ),
  } satisfies FlagConfig;
};
