import { describe, expect, it } from "@effect/vitest";
import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { reachIn } from "@louver/contracts/list/access/reach";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { createdAt } from "#test/setup/overview.ts";

const project = (digit: string, key: string, name: string) => ({
  createdAt,
  id: ProjectIdSchema.make(`019c0000-0000-7000-8000-00000000000${digit}`),
  key: EntityKeySchema.make(key),
  name: NameSchema.make(name),
});

const shop = project("1", "shop", "Shop");
const bakery = project("2", "bakery", "Bakery");
const secondShop = project("3", "shop-2", "Shop");
const hidden = project("4", "secret", "Secret");

const reachOf = reachIn([shop, bakery, secondShop]);

const chosen = (...projects: readonly (typeof shop)[]) =>
  Option.getOrUndefined(
    reachOf({ projects: Arr.map(projects, ({ id }) => id), readOnly: true })
  );

describe(reachIn, () => {
  it("counts only projects that the user can see", () => {
    expect(chosen(shop, bakery, hidden)).toStrictEqual({ count: 2 });
    expect(chosen(hidden)).toStrictEqual({ count: 0 });
  });

  it("names the only one, also beside one that the user cannot see", () => {
    expect(chosen(hidden, bakery)).toStrictEqual({
      count: 1,
      only: { isNameShared: false, key: "bakery", name: "Bakery" },
    });
  });

  it("says when another project has the same name", () => {
    expect(chosen(secondShop)).toStrictEqual({
      count: 1,
      only: { isNameShared: true, key: "shop-2", name: "Shop" },
    });
  });

  it("has nothing to say about all projects", () => {
    expect(reachOf({ projects: "all", readOnly: true })).toStrictEqual(
      Option.none()
    );
  });
});
