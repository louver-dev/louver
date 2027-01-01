import { wholeWeight } from "@louver/core/ruleset/serve";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Result from "effect/Result";

import { readShare } from "#dashboard/domain/share.ts";
import { weightsOf, withWeight } from "#dashboard/flag-config/shares.ts";
import type { Split } from "#dashboard/flag-config/shares.ts";

import { isSameServe } from "./serve.ts";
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
    Option.match({ onNone: () => split, onSome: (known) => known.from }),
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

/**
 * What a person types, after the server saved a share that they typed in the same field before. The
 * others follow from `saved` from now on, so that nobody loses a variant whose share goes up from
 * there. Nothing changes if the saved shares come from somewhere else, for example because the person
 * typed another share since. Nothing changes after 0 % either, because nobody has the variant then, or
 * after 100 %, because then the others have no shares to follow from.
 */
export const typeAfterSave = (serve: EditableServe, saved: Serve) => {
  if (serve.type === "variant" || saved.type === "variant") {
    return serve;
  }

  const { split, typed } = serve;
  const from = saved.split;

  return typed.pipe(
    Option.filter((share) => {
      const { variant } = share;
      const weight = weightIn(from, variant);
      const sent = withWeight(share.from, { variant, weight });

      return (
        weight > 0 &&
        weight < wholeWeight &&
        isSameServe({ ...saved, split: sent }, saved)
      );
    }),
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
