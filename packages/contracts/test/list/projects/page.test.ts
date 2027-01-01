import { describe, expect, it } from "@effect/vitest";
import { ProjectIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { projectsPageOf } from "@louver/contracts/list/projects/page";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";

import { createdAt } from "#test/setup/overview.ts";

const idOf = (digit: number) =>
  ProjectIdSchema.make(`019c0000-0000-7000-8000-00000000000${digit}`);

const projects = Arr.map(
  [
    { key: "web", name: "Web shop" },
    { key: "cafe-berlin", name: "Café" },
    { key: "shop", name: "Shop" },
    { key: "staff", name: "Shop for staff" },
  ],
  ({ key, name }, index) => ({
    createdAt,
    id: idOf(index + 1),
    key: EntityKeySchema.make(key),
    name: NameSchema.make(name),
  })
);

const found = (query: string, rows = 10, first: readonly ProjectId[] = []) => {
  const page = projectsPageOf(projects, { first, query, rows });

  return { ...page, rows: Arr.map(page.rows, ({ key }) => key) };
};

describe(projectsPageOf, () => {
  it("keeps the order of the projects without a search", () => {
    expect(found("", 3)).toStrictEqual({
      count: 4,
      rows: ["web", "cafe-berlin", "shop"],
      total: 4,
    });
  });

  it("finds names and keys, the best one first", () => {
    expect(found("shop")).toStrictEqual({
      count: 3,
      rows: ["shop", "staff", "web"],
      total: 4,
    });

    expect(found("CAFE berlin").rows).toStrictEqual(["cafe-berlin"]);
  });

  it("puts the wanted ones before the others until somebody searches", () => {
    const first = [idOf(4), idOf(1)];

    expect(found("", 3, first).rows).toStrictEqual([
      "web",
      "staff",
      "cafe-berlin",
    ]);

    expect(found("shop", 3, first).rows).toStrictEqual([
      "shop",
      "staff",
      "web",
    ]);
  });
});
