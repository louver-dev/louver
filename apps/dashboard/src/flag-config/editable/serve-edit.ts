import { wholeWeight } from "@louver/core/ruleset/serve";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Result from "effect/Result";

import { readShare } from "#dashboard/domain/share.ts";
import {
  isSameSplit,
  weightsOf,
  withWeight,
} from "#dashboard/flag-config/shares.ts";
import type { Split } from "#dashboard/flag-config/shares.ts";

import { finishServe, isSameServe } from "./serve.ts";
import type { EditableServe } from "./serve.ts";

const halves = 2;

/** Divides everybody between the variant they got and the first other one in `candidates`, half and half. Without another variant there is nothing to divide. */
export const divideInHalves = (
  serve: EditableServe,
  {
    candidates,
    variants,
  }: {
    readonly candidates: readonly string[];
    readonly variants: readonly string[];
  }
) => {
  if (serve.type === "rollout") {
    return serve;
  }

  return Arr.findFirst(candidates, (id) => id !== serve.variant).pipe(
    Option.map((variant) =>
      withWeight(weightsOf(serve, variants), {
        variant,
        weight: wholeWeight / halves,
      })
    ),
    Option.match({
      onNone: () => serve,
      onSome: (split) =>
        ({
          kind: "user",
          split: Arr.filter(split, ({ weight }) => weight > 0),
          type: "rollout",
          typed: Option.none(),
        }) satisfies EditableServe,
    })
  );
};

/**
 * Writes a share as the person types it. The others follow as soon as it is a percent. A variant
 * with 0 % that is not in `variants` any more, because somebody deleted it, gets nothing.
 */
export const typeShare = (
  serve: EditableServe,
  {
    text,
    variant,
    variants,
  }: {
    readonly text: string;
    readonly variant: string;
    readonly variants: readonly string[];
  }
) => {
  const split = weightsOf(serve, variants);
  const typed = serve.type === "rollout" ? serve.typed : Option.none();

  const from = typed.pipe(
    Option.filter((known) => known.variant === variant),
    Option.match({
      onNone: () => split,
      onSome: (known) =>
        weightsOf(
          { kind: "user", split: known.from, type: "rollout" },
          variants
        ),
    }),
    Arr.filter(
      ({ variant: id, weight }) => weight > 0 || Arr.contains(variants, id)
    )
  );

  return {
    kind: serve.type === "rollout" ? serve.kind : "user",
    split: Result.match(readShare(text), {
      onFailure: () => split,
      onSuccess: (weight) => withWeight(from, { variant, weight }),
    }),
    type: "rollout",
    typed: Option.some({ from, text, variant }),
  } satisfies EditableServe;
};

const weightIn = (split: Split, variant: string) =>
  Arr.findFirst(split, (part) => part.variant === variant).pipe(
    Option.match({ onNone: () => 0, onSome: ({ weight }) => weight })
  );

const leadsTo = (
  from: Split,
  { saved, variant }: { readonly saved: Split; readonly variant: string }
) => {
  const weight = weightIn(saved, variant);

  return (
    Arr.every(saved, (part) => part.weight < wholeWeight) &&
    isSameSplit(withWeight(from, { variant, weight }), saved)
  );
};

/**
 * What a person types, after the server saved a share that they typed in the same field before. The
 * others follow from `saved` from now on, so that nobody loses a variant whose share goes up from
 * there. The text in the field stays. Nothing changes if the saved shares come from somewhere else, for
 * example because the person typed another share since. Nothing changes either if a variant had 100 %
 * and has less now, because then the others have no saved shares to follow from. If the person
 * typed 100 % of all users and it is saved, the variant stands alone again.
 */
export const typeAfterSave = (serve: EditableServe, saved: Serve) => {
  if (serve.type === "variant") {
    return serve;
  }

  const { split, typed } = serve;

  const isSaved = Option.exists(finishServe(serve), (finished) =>
    isSameServe(finished, saved)
  );

  if (saved.type === "variant") {
    const isWhole = Option.exists(
      typed,
      ({ variant }) => variant === saved.variant
    );

    return isSaved && isWhole ? saved : serve;
  }

  const from = Arr.map(split, ({ variant }) => ({
    variant,
    weight: weightIn(saved.split, variant),
  }));

  return typed.pipe(
    Option.filter(
      (share) =>
        isSaved ||
        leadsTo(share.from, { saved: saved.split, variant: share.variant })
    ),
    Option.match({
      onNone: () => serve,
      onSome: (share) => {
        const { variant } = share;
        const weight = weightIn(split, variant);

        return {
          ...serve,
          split: withWeight(from, { variant, weight }),
          typed: Option.some({ ...share, from }),
        } satisfies EditableServe;
      },
    })
  );
};
