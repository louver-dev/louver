import type { FlagDetailsSchema } from "@louver/contracts/flag/flag";
import { KeySchema } from "@louver/contracts/key";
import { VariantsSchema } from "@louver/contracts/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const PartSchema = Schema.Literals(["name", "value"]);

const StateSchema = Schema.Literals(["off", "on"]);

const RowSchema = Schema.Struct({
  id: Schema.Natural,
  isChecked: Schema.Boolean,
  name: Schema.String,
  refused: Schema.Array(PartSchema),
  value: Schema.String,
});

const OwnVariantsSchema = Schema.Struct({
  off: Schema.Natural,
  on: Schema.Natural,
  rows: Schema.NonEmptyArray(RowSchema),
});

type Row = typeof RowSchema.Type;

/** The variants of a flag, and which one it serves when it is on or off. */
export type ServedVariants = Pick<
  typeof FlagDetailsSchema.Type,
  "defaultVariants" | "variants"
>;

export type OwnVariantsState = typeof OwnVariantsSchema.Type;

const isKey = Schema.is(KeySchema);

const decodeValue = Schema.decodeOption(Schema.fromJsonString(Schema.Json));

const encodeValue = Schema.encodeOption(Schema.fromJsonString(Schema.Json));

const decodeVariants = Schema.decodeOption(VariantsSchema);

const emptyRow = (id: number) => ({
  id,
  isChecked: false,
  name: "",
  refused: [],
  value: "",
});

const nameProblem = ({ rows }: OwnVariantsState, { id, name }: Row) => {
  if (Str.isEmpty(name)) {
    return Option.some("nameMissing" as const);
  }

  if (!isKey(name)) {
    return Option.some("keyInvalid" as const);
  }

  return Option.map(
    Arr.findFirst(
      Arr.takeWhile(rows, (row) => row.id !== id),
      (row) => row.name === name
    ),
    () => "variantTaken" as const
  );
};

const valueProblem = ({ value }: Row) => {
  if (Str.isEmpty(Str.trim(value))) {
    return Option.some("valueMissing" as const);
  }

  return Option.match(decodeValue(value), {
    onNone: () => Option.some("valueInvalid" as const),
    onSome: (json) =>
      Option.isSome(decodeVariants([{ id: "any", value: json }]))
        ? Option.none()
        : Option.some("valueTooDeep" as const),
  });
};

const problemOf = (
  variants: OwnVariantsState,
  row: Row,
  part: typeof PartSchema.Type
) =>
  Option.orElse(
    part === "name" ? nameProblem(variants, row) : valueProblem(row),
    () =>
      Arr.contains(row.refused, part)
        ? Option.some("refused" as const)
        : Option.none()
  );

const mapRows = (variants: OwnVariantsState, change: (row: Row) => Row) => ({
  ...variants,
  rows: Arr.map(variants.rows, (row) => change(row)),
});

const partAt = (path: readonly (number | string)[], index: number) => {
  const [first, row, field] = path;

  if (first !== "variants" || row !== index) {
    return [];
  }

  return field === "id" ? ["name" as const] : ["value" as const];
};

/** The variants that a person writes down for a flag, each with a name and a value in JSON. */
export const OwnVariants = {
  Part: PartSchema,
  Schema: OwnVariantsSchema,
  /** The state of the flag, which serves another variant when it is off. */
  State: StateSchema,
  add: (variants: OwnVariantsState) => {
    const last = Arr.reduce(variants.rows, 0, (max, { id }) =>
      Math.max(max, id)
    );

    return { ...variants, rows: Arr.append(variants.rows, emptyRow(last + 1)) };
  },
  change: (
    variants: OwnVariantsState,
    {
      part,
      row,
      text,
    }: {
      readonly part: typeof PartSchema.Type;
      readonly row: number;
      readonly text: string;
    }
  ) =>
    mapRows(variants, (known) =>
      known.id === row
        ? {
            ...known,
            [part]: text,
            refused: Arr.filter(known.refused, (refused) => refused !== part),
          }
        : known
    ),
  /** Shows what is wrong in every row that is there now. */
  check: (variants: OwnVariantsState) =>
    mapRows(variants, (row) => ({ ...row, isChecked: true, refused: [] })),
  /** What to send, once every row is right. */
  details: (variants: OwnVariantsState) => {
    const { off, on, rows } = variants;

    const nameOf = (id: number) =>
      Option.map(
        Arr.findFirst(rows, (row) => row.id === id),
        ({ name }) => name
      );

    const decoded = Arr.map(rows, (row) =>
      Option.isSome(problemOf(variants, row, "name"))
        ? Option.none()
        : Option.map(decodeValue(row.value), (value) => ({
            id: row.name,
            value,
          }))
    );

    return Option.all({
      defaultVariants: Option.all({ off: nameOf(off), on: nameOf(on) }),
      variants: Option.flatMap(Option.all(decoded), (all) =>
        decodeVariants(all)
      ),
    });
  },
  /** Opens the variants of a flag for changes. */
  edit: ({ defaultVariants, variants }: ServedVariants) => {
    const rows = Arr.map(variants, ({ id, value }, index) => ({
      ...emptyRow(index),
      name: id,
      value: Option.getOrElse(encodeValue(value), () => ""),
    }));

    const rowOf = (name: string) =>
      Arr.findFirst(rows, (row) => row.name === name).pipe(
        Option.map(({ id }) => id),
        Option.getOrElse(() => 0)
      );

    return OwnVariantsSchema.make({
      off: rowOf(defaultVariants.off),
      on: rowOf(defaultVariants.on),
      rows: Arr.isArrayNonEmpty(rows) ? rows : [emptyRow(0)],
    });
  },
  empty: () =>
    OwnVariantsSchema.make({ off: 1, on: 0, rows: [emptyRow(0), emptyRow(1)] }),
  problem: (
    variants: OwnVariantsState,
    row: typeof RowSchema.Type,
    part: typeof PartSchema.Type
  ) => (row.isChecked ? problemOf(variants, row, part) : Option.none()),
  /** Marks what the server refused, by the paths of its issues. */
  refuse: (
    variants: OwnVariantsState,
    paths: readonly (readonly (number | string)[])[]
  ) => ({
    ...variants,
    rows: Arr.map(variants.rows, (row, index) => ({
      ...row,
      refused: Arr.dedupe(Arr.flatMap(paths, (path) => partAt(path, index))),
    })),
  }),
  /** Takes a row away. If the flag served it, the first or the last row takes its place. */
  remove: (variants: OwnVariantsState, id: number) =>
    Option.match(
      Option.liftPredicate(
        Arr.filter(variants.rows, (row) => row.id !== id),
        Arr.isArrayNonEmpty
      ),
      {
        onNone: () => variants,
        onSome: (rows) => ({
          off: variants.off === id ? Arr.lastNonEmpty(rows).id : variants.off,
          on: variants.on === id ? Arr.headNonEmpty(rows).id : variants.on,
          rows,
        }),
      }
    ),
  serve: (
    variants: OwnVariantsState,
    state: typeof StateSchema.Type,
    id: number
  ) => ({ ...variants, [state]: id }),
};
