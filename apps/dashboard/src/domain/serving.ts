import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { EnvironmentId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Match from "effect/Match";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { wholeWeight } from "./share.ts";
import { tonedVariants } from "./variants.ts";

export type Flag = typeof FlagOverviewSchema.Type;

type EnvironmentOverview = Flag["environments"][number];

/**
 * What a flag does in one environment. `on` serves one variant to everyone, `off` serves everyone the
 * variant for an off flag, and `new` waits for its first configuration. Everything else is `partial`,
 * also a flag that is fully on for organizations, because people without one get the variant for an
 * off flag. A key for `user` counts as something that everybody has.
 */
export const FlagStateSchema = Schema.Literals(["partial", "on", "off", "new"]);

export type FlagState = typeof FlagStateSchema.Type;

const weightOf = (
  { fallthrough, offVariant, on }: EnvironmentOverview,
  variant: string
) =>
  Match.value(
    on ? fallthrough : { type: "variant" as const, variant: offVariant }
  ).pipe(
    Match.discriminatorsExhaustive("type")({
      rollout: ({ split }) =>
        Num.sumAll(
          Arr.map(split, (part) => (part.variant === variant ? part.weight : 0))
        ),
      variant: (serve) => (serve.variant === variant ? wholeWeight : 0),
    })
  );

const sharesOf = (flag: Flag, environment: EnvironmentOverview) =>
  Fn.pipe(
    tonedVariants(flag, environment.offVariant),
    Arr.map((toned) => ({
      ...toned,
      share: weightOf(environment, toned.variant) / wholeWeight,
    })),
    Arr.filter(({ share }) => share > 0)
  );

const dividingKind = ({ fallthrough, on }: EnvironmentOverview) =>
  on && fallthrough.type === "rollout" && fallthrough.kind !== "user"
    ? Option.some(fallthrough.kind)
    : Option.none();

const stateOf = (
  environment: EnvironmentOverview,
  shares: ReturnType<typeof sharesOf>
) => {
  const { on, rules, targets } = environment;
  const isOff = Arr.every(shares, ({ tone }) => tone === "stone");
  const reachesAll = isOff || Option.isNone(dividingKind(environment));

  const isSameForEveryone =
    rules + targets === 0 && Arr.length(shares) === 1 && reachesAll;

  if (on && !isSameForEveryone) {
    return "partial" as const;
  }

  return isOff ? ("off" as const) : ("on" as const);
};

/** The revision of the configuration of a flag or a segment in an environment. It is 0 until somebody configures it there. */
export const revisionIn = (
  {
    environments,
  }: {
    readonly environments: readonly {
      readonly environmentId: EnvironmentId;
      readonly revision: number;
    }[];
  },
  environmentId: EnvironmentId
) =>
  Arr.findFirst(
    environments,
    (environment) => environment.environmentId === environmentId
  ).pipe(
    Option.map(({ revision }) => revision),
    Option.getOrElse(() => 0)
  );

/**
 * What a flag serves in an environment. `shares` is what people get when no rule and no target fits
 * them, from 0 to 1, with the variant for an off flag at the end and in the tone `stone`. With a
 * `dividedBy`, such as "organization", they hold only for people who send a key of this kind. A flag
 * that nobody has configured has no shares, and `changedAt` is the time when the flag was created.
 */
export const servingIn = (flag: Flag, environmentId: EnvironmentId) =>
  Arr.findFirst(
    flag.environments,
    (environment) =>
      environment.environmentId === environmentId && environment.revision > 0
  ).pipe(
    Option.map((environment) => {
      const { lastChange, rules, targets } = environment;
      const shares = sharesOf(flag, environment);

      return {
        changedAt: lastChange?.createdAt ?? flag.createdAt,
        changedBy: Option.fromNullishOr(lastChange?.actorId),
        dividedBy: dividingKind(environment),
        hasTargets: targets > 0,
        state: stateOf(environment, shares),
        rules,
        shares,
      };
    }),
    Option.getOrElse(() => ({
      changedAt: flag.createdAt,
      changedBy: Option.none(),
      dividedBy: Option.none(),
      hasTargets: false,
      rules: 0,
      shares: [],
      state: "new" as const,
    }))
  );

export type Serving = ReturnType<typeof servingIn>;
