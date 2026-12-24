import type { BetterAuthOptions } from "better-auth";
import type { DBAdapter } from "better-auth/adapters";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const options = {
  rateLimit: { storage: "database" },
  user: {
    additionalFields: { owner: { input: false, type: "boolean" } },
  },
} satisfies BetterAuthOptions;

const connector = Schema.Literals(["AND", "OR"]);
const equality = Schema.Literals(["eq", "ne"]);
const order = Schema.Literals(["gt", "gte", "lt", "lte"]);
const few = Schema.isMaxLength(3);

const names = ["ada", "bob", "cleo", "dan"] as const;
const NameSchema = Schema.Literals(names);
const NumberSchema = Schema.Literals([0, 1, 2, 3]);

const DateSchema = Schema.Date.check(
  Schema.isBetweenDate({
    maximum: DateTime.toDate(DateTime.makeUnsafe(2)),
    minimum: DateTime.toDate(DateTime.makeUnsafe(0)),
  })
);

const LimitWhereSchema = Schema.mutable(
  Schema.Array(
    Schema.Union([
      Schema.Struct({
        connector,
        field: Schema.Literals(["count", "lastRequest"]),
        operator: Schema.Union([equality, order]),
        value: NumberSchema,
      }),
      Schema.Struct({
        connector,
        field: Schema.Literal("count"),
        operator: Schema.Literal("in"),
        value: Schema.mutable(Schema.Array(NumberSchema)).check(few),
      }),
      Schema.Struct({
        connector,
        field: Schema.Literal("key"),
        operator: equality,
        value: NameSchema,
      }),
    ])
  )
).check(few);

const StepSchema = Schema.Struct({
  count: NumberSchema,
  direction: Schema.Literals(["asc", "desc"]),
  key: NameSchema,
  limit: Schema.Literals([1, 2, 10]),
  method: Schema.Literals([
    "consumeOne",
    "count",
    "delete",
    "deleteMany",
    "findMany",
    "findOne",
    "incrementOne",
    "update",
    "updateMany",
  ]),
  offset: Schema.Literals([0, 1]),
  where: LimitWhereSchema,
});

export const LimitsCaseSchema = Schema.Struct({
  rows: Schema.Record(
    NameSchema,
    Schema.Struct({ count: NumberSchema, lastRequest: NumberSchema })
  ),
  steps: Schema.Array(StepSchema).check(few),
});

export const UsersCaseSchema = Schema.Struct({
  rows: Schema.Record(
    NameSchema,
    Schema.Struct({
      createdAt: DateSchema,
      image: Schema.NullOr(Schema.Literal("cat")),
      owner: Schema.Boolean,
    })
  ),
  where: Schema.mutable(
    Schema.Array(
      Schema.Union([
        Schema.Struct({
          connector,
          field: Schema.Literal("createdAt"),
          operator: order,
          value: DateSchema,
        }),
        Schema.Struct({
          connector,
          field: Schema.Literal("image"),
          operator: equality,
          value: Schema.NullOr(Schema.Literals(["cat", "dog"])),
        }),
        Schema.Struct({
          connector,
          field: Schema.Literal("owner"),
          operator: equality,
          value: Schema.Boolean,
        }),
      ])
    )
  ).check(few),
});

const fill = Effect.fnUntraced(function* (
  adapter: DBAdapter,
  model: string,
  rowOf: (name: (typeof names)[number]) => object
) {
  yield* Effect.promise(() => adapter.deleteMany({ model, where: [] }));

  yield* Effect.forEach(
    names,
    (name) =>
      Effect.promise(() =>
        adapter.create({
          data: { id: `id of ${name}`, ...rowOf(name) },
          forceAllowId: true,
          model,
        })
      ),
    { concurrency: 1 }
  );
});

const inOrder = { direction: "asc", field: "id" } as const;

const takeStep = (
  adapter: DBAdapter,
  { count, key, method, ...step }: typeof StepSchema.Type
) => {
  const { direction, limit, offset, where } = step;
  const model = "rateLimit";
  const all = { model, where };
  const one = { model, where: [{ field: "key", value: key }, ...where] };

  const steps = {
    consumeOne: () => adapter.consumeOne(one),
    count: () => adapter.count(all),
    delete: () => adapter.delete(all),
    deleteMany: () => adapter.deleteMany(all),
    findMany: () =>
      adapter.findMany({
        ...all,
        sortBy: { direction, field: "key" },
        limit,
        offset,
      }),
    findOne: () => adapter.findOne(one),
    incrementOne: () =>
      adapter.incrementOne({
        ...one,
        increment: { count },
        set: { lastRequest: count },
      }),
    update: () => adapter.update({ ...one, update: { count } }),
    updateMany: () => adapter.updateMany({ ...all, update: { count } }),
  };

  return steps[method]();
};

/** Runs the steps and returns the result of each step with the rows after it. */
export const changeLimits = Effect.fnUntraced(function* (
  adapter: DBAdapter,
  { rows, steps }: typeof LimitsCaseSchema.Type
) {
  yield* fill(adapter, "rateLimit", (key) => ({ key, ...rows[key] }));

  return yield* Effect.forEach(
    steps,
    (step) =>
      Effect.all(
        {
          answer: Effect.promise(() => takeStep(adapter, step)),
          left: Effect.promise(() =>
            adapter.findMany({ model: "rateLimit", sortBy: inOrder })
          ),
        },
        { concurrency: 1 }
      ),
    { concurrency: 1 }
  );
});

export const findUsers = Effect.fnUntraced(function* (
  adapter: DBAdapter,
  { rows, where }: typeof UsersCaseSchema.Type
) {
  yield* fill(adapter, "user", (name) => ({
    email: `${name}@example.com`,
    emailVerified: true,
    name,
    updatedAt: rows[name].createdAt,
    ...rows[name],
  }));

  return yield* Effect.promise(() =>
    adapter.findMany({ model: "user", sortBy: inOrder, where })
  );
});
