import { bucketOf } from "~/evaluate/bucket.ts";
import type { Reason } from "~/evaluate/evaluation.ts";
import { listsContext, matchesCondition } from "~/evaluate/matching.ts";
import { own } from "~/evaluate/own.ts";
import type { EvaluationContext } from "~/ruleset/context.ts";
import type { Flag } from "~/ruleset/flag.ts";
import type { Ruleset } from "~/ruleset/ruleset.ts";
import type { Serve } from "~/ruleset/serve.ts";

const choose = (serve: Serve, salt: string, context: EvaluationContext) => {
  if (serve.type === "variant") {
    return { rollout: false, variant: serve.variant };
  }

  const entry = own(context, serve.kind);

  if (entry === undefined) {
    return { missingKind: serve.kind };
  }

  const bucket = bucketOf(salt, entry.key);
  let end = 0;

  const share = serve.split.find(({ weight }) => {
    end += weight;

    return end > bucket;
  });

  return { rollout: true, variant: share?.variant };
};

export const decide: (
  flag: Flag,
  segments: Ruleset["segments"],
  context: EvaluationContext
) => { readonly reason: Reason; readonly variant: string | undefined } = (
  flag,
  segments,
  context
) => {
  if (!flag.on) {
    return { reason: { type: "off" }, variant: flag.offVariant };
  }

  const target = flag.targets.find((list) => listsContext(list, context));

  if (target !== undefined) {
    return {
      reason: { kind: target.kind, type: "target" },
      variant: target.variant,
    };
  }

  for (const { conditions, id, serve } of flag.rules) {
    const isMatch = conditions.every((condition) =>
      matchesCondition(condition, segments, context)
    );

    const choice = isMatch ? choose(serve, flag.salt, context) : undefined;

    if (choice !== undefined && choice.missingKind === undefined) {
      return {
        reason: { rollout: choice.rollout, rule: id, type: "rule" },
        variant: choice.variant,
      };
    }
  }

  const choice = choose(flag.fallthrough, flag.salt, context);

  return choice.missingKind === undefined
    ? {
        reason: { rollout: choice.rollout, type: "fallthrough" },
        variant: choice.variant,
      }
    : {
        reason: { kind: choice.missingKind, type: "missingContext" },
        variant: flag.offVariant,
      };
};
