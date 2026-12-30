import { wholeWeight } from "@louver/contracts/ruleset/serve";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Result from "effect/Result";

import { readShare } from "#dashboard/domain/share.ts";
import { weightsOf, withWeight } from "#dashboard/flag-config/shares.ts";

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

/** Writes a share as the person types it. The others follow as soon as it is a percent. */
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
    Option.match({ onNone: () => split, onSome: (known) => known.from })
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
