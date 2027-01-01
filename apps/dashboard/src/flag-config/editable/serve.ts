import { wholeWeight } from "@louver/core/ruleset/serve";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { readShare } from "#dashboard/domain/share.ts";
import type { Split } from "#dashboard/flag-config/shares.ts";
import { isKind } from "#dashboard/flag-config/targets/targets.ts";

const SplitSchema = Schema.Array(
  Schema.Struct({ variant: Schema.String, weight: Schema.Natural })
);

/**
 * What a rule serves while a person changes it. `kind` is the text as the person wrote it. `typed`
 * is the share that they write at the moment, and `from` has the shares that it counts from: the ones
 * before that, or the saved ones after a save.
 */
export const EditableServeSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("variant"), variant: Schema.String }),
  Schema.Struct({
    kind: Schema.String,
    split: SplitSchema,
    type: Schema.Literal("rollout"),
    typed: Schema.Option(
      Schema.Struct({
        from: SplitSchema,
        text: Schema.String,
        variant: Schema.String,
      })
    ),
  }),
]);

export type EditableServe = typeof EditableServeSchema.Type;

/** Opens what a saved rule serves for changes. */
export const editServe = (serve: Serve) =>
  serve.type === "variant"
    ? serve
    : ({ ...serve, typed: Option.none() } satisfies EditableServe);

const gapOfRollout = ({
  kind,
  typed,
}: Pick<
  Extract<EditableServe, { readonly type: "rollout" }>,
  "kind" | "typed"
>) => {
  const wrongShare = Option.flatMap(typed, ({ text, variant }) =>
    readShare(text).pipe(
      Result.getFailure,
      Option.map((problem) => ({ gap: "share" as const, problem, variant }))
    )
  );

  return isKind(kind)
    ? Option.getOrUndefined(wrongShare)
    : { gap: "kind" as const };
};

/** What a distribution still needs before anybody can save it: a kind that divides it, or a share that is a percent. */
export const gapOfServe = (serve: EditableServe) =>
  Option.fromUndefinedOr(
    serve.type === "variant" ? undefined : gapOfRollout(serve)
  );

const served = (split: Split) => Arr.filter(split, ({ weight }) => weight > 0);

const isSameSplit = (left: Split, right: Split) =>
  Equal.equals(served(left), served(right));

/**
 * What to save, or nothing while it is unfinished. After a person typed a share, a variant with
 * 0 % leaves the distribution, and one with 100 % of all users is served without a distribution.
 */
export const finishServe = (serve: EditableServe) => {
  if (serve.type === "variant") {
    return Option.some<Serve>(serve);
  }

  if (Option.isSome(gapOfServe(serve))) {
    return Option.none<Serve>();
  }

  const { kind, split, type, typed } = serve;

  const from = Option.filter(typed, (share) => isSameSplit(share.from, split));

  const saved = from.pipe(
    Option.map((share) => share.from),
    Option.getOrElse(() => (Option.isSome(typed) ? served(split) : split))
  );

  const winner = Arr.findFirst(
    kind === "user" && Option.isSome(typed) && Option.isNone(from) ? saved : [],
    ({ weight }) => weight === wholeWeight
  );

  return Option.some<Serve>(
    Option.isSome(winner)
      ? { type: "variant", variant: winner.value.variant }
      : { kind, type, split: saved }
  );
};

/** Whether two rules serve the same to everybody. A variant with 0 % makes no difference. */
export const isSameServe = (left: Serve, right: Serve) =>
  left.type === "rollout" && right.type === "rollout"
    ? left.kind === right.kind && isSameSplit(left.split, right.split)
    : Equal.equals(left, right);
