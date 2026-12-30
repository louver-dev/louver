import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Segment } from "@louver/core/ruleset/segment";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";

export { segmentsIn } from "@louver/contracts/ruleset/flag";

/** The attribute that every kind of context has. It says who or what is asking. */
export const keyAttribute = "key";

/** Something that the answer of a flag can depend on, such as the `country` of a `user`. */
export const CheckFieldSchema = Schema.Struct({
  attribute: Schema.String,
  kind: Schema.String,
});

type CheckField = typeof CheckFieldSchema.Type;

const keyField = ({ kind }: { readonly kind: string }) => ({
  attribute: keyAttribute,
  kind,
});

const fieldsOfServe = (serve: Serve) =>
  serve.type === "rollout" ? [keyField(serve)] : [];

const fieldsOfConfig = ({ fallthrough, rules, targets }: FlagConfig) => [
  ...Arr.map(targets, (target) => keyField(target)),
  ...Arr.flatMap(rules, ({ conditions, serve }) => [
    ...Arr.filter(conditions, (condition) => condition.type === "attribute"),
    ...fieldsOfServe(serve),
  ]),
  ...fieldsOfServe(fallthrough),
];

const fieldsOfSegment = ({ excluded, included, rules }: Segment) => [
  ...Arr.map([...included, ...excluded], (list) => keyField(list)),
  ...Arr.flatMap(rules, ({ conditions }) => conditions),
];

/**
 * Everything that decides what a flag serves, and nothing else. Pass the `segments` that the rules
 * ask for. Each kind starts with its key, and `user` comes first.
 */
export const checkFields = (
  config: FlagConfig,
  segments: readonly Segment[]
) => {
  const used: readonly CheckField[] = [
    ...fieldsOfConfig(config),
    ...Arr.flatMap(segments, (segment) => fieldsOfSegment(segment)),
  ];

  const kinds = Arr.dedupe(["user", ...Arr.map(used, ({ kind }) => kind)]);

  return Arr.flatMap(kinds, (kind) =>
    Fn.pipe(
      Arr.filter(used, (field) => field.kind === kind),
      Arr.map(({ attribute }) => attribute),
      Arr.prepend(keyAttribute),
      Arr.dedupe,
      Arr.map((attribute) => ({ attribute, kind }) satisfies CheckField)
    )
  );
};
