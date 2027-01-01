import * as Arr from "effect/Array";
import * as JsonPatch from "effect/JsonPatch";
import * as JsonPointer from "effect/JsonPointer";
import * as Match from "effect/Match";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

interface Part {
  readonly path: string;
  readonly value: Schema.Json;
}

const isList = Schema.is(Schema.Array(Schema.Json));
const ObjectSchema = Schema.Record(Schema.String, Schema.Json);
const isObject = Schema.is(ObjectSchema);

const entriesOfObject = (value: typeof ObjectSchema.Type) =>
  Record.toEntries(value);

const entriesOf: (
  value: Schema.Json
) => readonly (readonly [string, Schema.Json])[] = (value) => {
  if (isList(value)) {
    return Arr.map(value, (item, index) => [String(index), item] as const);
  }

  return isObject(value) ? entriesOfObject(value) : [];
};

const partsIn: (part: Part) => readonly Part[] = ({ path, value }) =>
  Arr.flatMap(entriesOf(value), ([name, inner]) => {
    const part = {
      path: `${path}/${JsonPointer.escapeToken(name)}`,
      value: inner,
    };

    return [part, ...partsIn(part)];
  });

const PickSchema = Schema.Natural;

const JunkSchema = Schema.Union([
  Schema.Json,
  Schema.Literals(["", " a", "a\0b", "a\uD83D", "a b", "on", -1, 0.5]),
]);

/** One thing that can go wrong with saved data: a part is gone, is something else, or is there although it should not be. */
export const DamageSchema = Schema.Struct({
  how: Schema.Literals(["remove", "replace", "insert", "extend"]),
  place: PickSchema,
  from: Schema.Union([
    Schema.Struct({ junk: JunkSchema }),
    Schema.Struct({ copyOf: PickSchema }),
  ]),
});

/** Returns the data with this damage. */
export const damageTo = (
  saved: Schema.Json,
  { from, how, place }: typeof DamageSchema.Type
) => {
  const parts = partsIn({ path: "", value: saved });
  const partAt = (pick: number) => Arr.getUnsafe(parts, pick % parts.length);
  const { path, value: damaged } = partAt(place);
  const value = "junk" in from ? from.junk : partAt(from.copyOf).value;

  const change = Match.value(how).pipe(
    Match.withReturnType<JsonPatch.JsonPatchOperation>(),
    Match.when("remove", () => ({ op: "remove", path })),
    Match.when("insert", () => ({ path, value, op: "add" })),
    Match.when("replace", () => ({ path, value, op: "replace" })),
    Match.when("extend", () =>
      isObject(damaged)
        ? { value, op: "add", path: `${path}/more` }
        : { path, value, op: "replace" }
    ),
    Match.exhaustive
  );

  return JsonPatch.apply([change], saved);
};
