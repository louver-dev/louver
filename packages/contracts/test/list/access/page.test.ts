import { describe, expect, it } from "@effect/vitest";
import {
  assistantsPageOf,
  tokensPageOf,
} from "@louver/contracts/list/access/page";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { AccessTokenIdSchema } from "@louver/contracts/user/access-token";
import { AssistantIdSchema } from "@louver/contracts/user/assistant";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import { createdAt } from "#test/setup/overview.ts";

const everything = { query: "", rows: 50 };

const tokensWith = (
  some: readonly { readonly end: string; readonly name: string }[]
) =>
  Arr.map(some, ({ end, name }, index) => ({
    createdAt,
    expiresAt: Option.none(),
    id: AccessTokenIdSchema.make(
      `019c0000-0000-7000-8000-${Str.padStart(12, "0")(String(index))}`
    ),
    lastCharacters: end,
    limits: noLimits,
    name: NameSchema.make(name),
  }));

const assistantsWith = (...names: readonly string[]) =>
  Arr.map(names, (name, index) => ({
    connectedAt: createdAt,
    id: AssistantIdSchema.make(Str.padStart(64, "0")(String(index))),
    lastSeenAt: createdAt,
    limits: noLimits,
    website: `${index}.example`,
    name,
  }));

const labelsOf = ({
  rows,
}: {
  readonly rows: readonly { readonly label: string }[];
}) => Arr.map(rows, ({ label }) => label);

describe(tokensPageOf, () => {
  const tokens = tokensWith([
    { end: "aaaa", name: "CI" },
    { end: "x7Kq", name: "Laptop" },
    { end: "bbbb", name: "CI" },
  ]);

  it("says the last characters of tokens with the same name", () => {
    expect(labelsOf(tokensPageOf(tokens, everything))).toStrictEqual([
      "CI (…aaaa)",
      "Laptop",
      "CI (…bbbb)",
    ]);
  });

  it("finds a token by its last characters, with the label it always has", () => {
    const page = tokensPageOf(tokens, { ...everything, query: "bbbb" });

    expect(labelsOf(page)).toStrictEqual(["CI (…bbbb)"]);

    expect(page).toMatchObject({ count: 1, total: 3 });
  });
});

describe(assistantsPageOf, () => {
  const assistants = assistantsWith("Claude Code", "Codex", "Claude Code");

  it("numbers assistants with the same name, also when it shows only some", () => {
    expect(labelsOf(assistantsPageOf(assistants, everything))).toStrictEqual([
      "Claude Code 1",
      "Codex",
      "Claude Code 2",
    ]);

    expect(
      labelsOf(assistantsPageOf(assistants, { query: "", rows: 1 }))
    ).toStrictEqual(["Claude Code 1"]);
  });

  it.each([
    ["Claude 2", "Claude Code 2"],
    ["1.example", "Codex"],
  ])("finds an assistant with %s", (query, label) => {
    expect(
      labelsOf(assistantsPageOf(assistants, { query, rows: 50 }))
    ).toStrictEqual([label]);
  });
});
