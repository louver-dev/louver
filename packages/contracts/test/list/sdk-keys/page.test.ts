import { describe, expect, it } from "@effect/vitest";
import { EnvironmentIdSchema, SdkKeyIdSchema } from "@louver/contracts/id";
import { sdkKeysPageOf } from "@louver/contracts/list/sdk-keys/page";
import { plain } from "@louver/contracts/list/search";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { createdAt } from "#test/setup/overview.ts";

const keysWith = (
  some: readonly { readonly end: string; readonly name: string }[]
) =>
  Arr.map(some, ({ end, name }, index) => ({
    createdAt,
    environmentId: EnvironmentIdSchema.make(
      "019c0000-0000-7000-8000-000000000101"
    ),
    id: SdkKeyIdSchema.make(
      `019c0000-0000-7000-8000-${Str.padStart(12, "0")(String(index))}`
    ),
    kind: "server" as const,
    lastCharacters: end,
    name: NameSchema.make(name),
  }));

const EndSchema = Schema.String.check(Schema.isPattern(/^[\w-]{4}$/u));
const hasLetter = Schema.isPattern(/[a-z0-9]/iu);

describe(sdkKeysPageOf, () => {
  it("keeps the order of the keys without a search", () => {
    const keys = keysWith([
      { end: "zzzz", name: "Web" },
      { end: "aaaa", name: "App" },
      { end: "mmmm", name: "Backend" },
    ]);

    const { rows, ...numbers } = sdkKeysPageOf(keys, { query: "", rows: 2 });

    expect(Arr.map(rows, ({ name }) => name)).toStrictEqual(["Web", "App"]);

    expect(numbers).toStrictEqual({ count: 3, total: 3 });
  });

  it("finds a word of the name", () => {
    const keys = keysWith([
      { end: "zzzz", name: "Web shop" },
      { end: "aaaa", name: "App" },
    ]);

    const { rows } = sdkKeysPageOf(keys, { query: "SHOP", rows: 10 });

    expect(Arr.map(rows, ({ name }) => name)).toStrictEqual(["Web shop"]);
  });

  it.effect.prop(
    "finds the key with exactly these last characters first",
    {
      end: EndSchema.check(hasLetter),
      others: Schema.Array(EndSchema),
    },
    ({ end, others }) =>
      Effect.sync(() => {
        const keys = keysWith(
          Arr.map([...others, end], (each) => ({ end: each, name: "Backend" }))
        );

        const { rows } = sdkKeysPageOf(keys, { query: end, rows: 1 });

        expect(
          Arr.map(rows, ({ lastCharacters }) => plain(lastCharacters))
        ).toStrictEqual([plain(end)]);
      })
  );
});
