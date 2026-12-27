import { plugin } from "@shadcn/lint";
import * as Record from "effect/Record";
import { definePlugin } from "vite-plus/lint/plugins";
import type { Context, ESTree, RuleMeta } from "vite-plus/lint/plugins";

const callExpression = "CallExpression";

const asMerge = (call: ESTree.CallExpression) =>
  call.callee.type === "MemberExpression" &&
  call.callee.property.type === "Identifier" &&
  call.callee.property.name === "class"
    ? { ...call, callee: { name: "cn", type: "Identifier" } }
    : call;

const readClassMethod = (rule: {
  readonly create: (
    context: Context
  ) => Readonly<Record<string, (call: ReturnType<typeof asMerge>) => void>>;
  readonly meta: RuleMeta;
}) => ({
  meta: rule.meta,
  create: (context: Context) => {
    const visitors = rule.create(context);

    return {
      ...visitors,
      [callExpression]: (call: ESTree.CallExpression) =>
        visitors[callExpression]?.(asMerge(call)),
    };
  },
});

/** The rules of `@shadcn/lint`, which also read the classes in `html.div.class("…")`. */
export default definePlugin({
  meta: plugin.meta,
  rules: Record.map(plugin.rules, (rule) => readClassMethod(rule)),
});
