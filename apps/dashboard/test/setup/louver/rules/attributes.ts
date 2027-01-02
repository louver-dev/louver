import { AttributesPageSchema } from "@louver/contracts/list/attributes/answer";
import { attributesPageOf } from "@louver/contracts/list/attributes/page";
import { Forbidden } from "@louver/contracts/project/access";
import { TooManyAttributes } from "@louver/contracts/sdk/contexts";
import type { AttributeRefSchema } from "@louver/contracts/sdk/contexts";
import type { KnownAttributeSchema } from "@louver/contracts/sdk/known-attributes";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";

import type { HandlersOf } from "#test/setup/louver/calls.ts";

type Known = typeof KnownAttributeSchema.Type;

type AttributeRef = typeof AttributeRefSchema.Type;

/** What the apps of Kiosk describe. A test can add something while the page is open. */
export const attributesOf = (
  attributes: readonly (typeof KnownAttributeSchema.Type)[]
) => Ref.makeUnsafe(attributes);

export interface AttributesStart {
  readonly attributes?: ReturnType<typeof attributesOf>;
  /** Whether people entered so many attributes that there is no space for another one. */
  readonly hasTooManyAttributes?: boolean;
  /** Whether the server refuses changes. */
  readonly isRefusing?: boolean;
}

const isAbout =
  ({ attribute, kind }: AttributeRef) =>
  (known: AttributeRef) =>
    known.attribute === attribute && known.kind === kind;

const together = (described: readonly Known[], entered: readonly Known[]) => {
  const all = [
    ...Arr.map(described, (one) => ({ ...one, source: "app" as const })),
    ...Arr.map(entered, (one) => ({ ...one, source: "person" as const })),
  ];

  const first = Arr.dedupeWith(all, (one, other) => isAbout(one)(other));

  return Arr.map(first, ({ attribute, kind }) => {
    const same = Arr.filter(all, isAbout({ attribute, kind }));

    return {
      attribute,
      kind,
      sources: Arr.dedupe(Arr.map(same, ({ source }) => source)),
      types: Arr.dedupe(Arr.flatMap(same, ({ types }) => types)),
      values: Arr.dedupe(Arr.flatMap(same, ({ values }) => values)),
    };
  });
};

/** The attributes of Kiosk. `changed` runs after a person entered or deleted one, and `version` names the state of the project. */
export const startAttributes = Effect.fnUntraced(function* (
  start: AttributesStart,
  {
    changed,
    version,
  }: {
    readonly changed: Effect.Effect<void>;
    readonly version: Effect.Effect<string>;
  }
) {
  const described = start.attributes ?? attributesOf([]);
  const entered = yield* Ref.make<readonly Known[]>([]);

  const listed = Effect.zipWith(Ref.get(described), Ref.get(entered), together);

  const allowed = Effect.when(
    new Forbidden({ needs: "editor" }),
    Effect.succeed(start.isRefusing ?? false)
  );

  return {
    "attributes.delete": Effect.fnUntraced(function* (ref) {
      yield* allowed;

      yield* Effect.forEach(
        [described, entered],
        (known) => Ref.update(known, Arr.filter(Predicate.not(isAbout(ref)))),
        { concurrency: 1, discard: true }
      );

      yield* changed;
    }),
    "attributes.enter": Effect.fnUntraced(function* ({
      attribute,
      description,
      kind,
    }) {
      yield* allowed;

      if (start.hasTooManyAttributes === true) {
        return yield* new TooManyAttributes();
      }

      yield* Ref.update(
        entered,
        Arr.append({
          attribute,
          kind,
          types: Predicate.isString(description) ? [description] : [],
          values: Predicate.isString(description) ? [] : description,
        })
      );

      return yield* changed;
    }),
    "attributes.list": Effect.fnUntraced(function* () {
      const attributes = yield* listed;

      return { attributes, version: yield* version };
    }),
    "attributes.page": Effect.fnUntraced(function* (question) {
      const all = yield* listed;

      return AttributesPageSchema.make({
        ...attributesPageOf(all, question),
        digest: "",
        version: yield* version,
      });
    }),
  } satisfies HandlersOf<"attributes">;
});
