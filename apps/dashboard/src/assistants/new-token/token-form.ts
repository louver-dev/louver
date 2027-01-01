import { NameSchema } from "@louver/contracts/text";
import { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ChosenState } from "#dashboard/assistants/limits/chosen-state.ts";
import { LimitsForm } from "#dashboard/assistants/limits/limits-form.ts";
import type { LimitsChange } from "#dashboard/assistants/limits/limits-form.ts";
import { NameForm } from "#dashboard/components/form/name-form.ts";

const periods = ["month", "quarter", "year"] as const;
const daysOf = { month: 30, quarter: 90, year: 365 };

export const LifetimeSchema = Schema.Literals([
  ...periods,
  "forever",
  "latest",
]);

export type Lifetime = typeof LifetimeSchema.Type;

/** The last time at which a token of this installation can expire, and the whole days until then. */
export const LimitSchema = Schema.Struct({
  days: Schema.Int,
  latest: Schema.Date,
});

const choice = {
  lifetime: LifetimeSchema,
  limit: Schema.Option(LimitSchema),
};

const TokenFormSchema = Schema.Struct({
  ...choice,
  limits: LimitsForm.Schema,
  name: NameForm.State,
});

export type TokenFormState = typeof TokenFormSchema.Type;

/** The name, the lifetime and the limits of a new token, ready to send. */
export const TokenDetailsSchema = Schema.Struct({
  ...choice,
  limits: AccessLimitsSchema,
  name: NameSchema,
});

/**
 * What the user chose for a new token. It starts without a limit, because the server names its
 * limit only when it refuses a token. `restrict` then leaves out the lifetimes that are too long.
 */
export const TokenForm = {
  Schema: TokenFormSchema,
  changeLimits: (form: TokenFormState, change: typeof LimitsChange.Type) => ({
    ...form,
    limits: LimitsForm.change(form.limits, change),
  }),
  changeName: (form: TokenFormState, name: string) => ({
    ...form,
    name: NameForm.change(name)(form.name),
  }),
  details: (
    { lifetime, limit, limits, name }: TokenFormState,
    known: ChosenState
  ) =>
    Option.all({
      lifetime: Option.some(lifetime),
      limit: Option.some(limit),
      limits: LimitsForm.value(limits, known),
      name: NameForm.value(name),
    }),
  empty: () => ({
    lifetime: "quarter" as const,
    limit: Option.none(),
    limits: LimitsForm.init(),
    name: NameForm.init(""),
  }),
  /** When the token expires if it is created `now`. */
  expiry: (
    { lifetime, limit }: typeof TokenDetailsSchema.Type,
    now: DateTime.Utc
  ) =>
    Match.value(lifetime).pipe(
      Match.when("forever", () => Option.none()),
      Match.when("latest", () => Option.map(limit, ({ latest }) => latest)),
      Match.orElse((period) =>
        now.pipe(
          DateTime.add({ days: daysOf[period] }),
          DateTime.toDateUtc,
          Option.some
        )
      )
    ),
  lifetimes: ({ limit }: TokenFormState) =>
    Option.match(limit, {
      onNone: () => [...periods, "forever" as const],
      onSome: ({ days }) =>
        Arr.append(
          Arr.filter(periods, (period) => daysOf[period] <= days),
          "latest" as const
        ),
    }),
  restrict: (form: TokenFormState, limit: typeof LimitSchema.Type) => ({
    ...form,
    lifetime: "latest" as const,
    limit: Option.some(limit),
  }),
  submit: (form: TokenFormState, known: ChosenState) => ({
    ...form,
    limits: LimitsForm.submit(form.limits, known),
    name: NameForm.submit(form.name),
  }),
};
