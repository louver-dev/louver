import { describe, expect, it } from "@effect/vitest";
import { pageOf } from "@louver/contracts/flag/list/page";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Option from "effect/Option";

import { flagOf, kioskIds } from "#test/setup/overview.ts";

const flagWith = (number: number, key: string, name: string) =>
  flagOf(number, {
    key: EntityKeySchema.make(key),
    name: NameSchema.make(name),
  });

describe(pageOf, () => {
  it.each([
    ["red-blue", "red--blue"],
    ["beta", "beta-"],
  ])("has %s as the best hit for its key, not %s", (key, other) => {
    const flags = [flagWith(1, key, "Zulu"), flagWith(2, other, "Alpha")];

    const { best } = pageOf(
      { items: flags, names: new Map() },
      {
        environmentId: kioskIds.environment,
        group: "auto",
        language: "en",
        maintainer: [],
        projectId: kioskIds.project,
        query: key,
        rows: 2,
        sort: ["", "auto"],
        state: [],
        tag: [],
      }
    );

    expect(best).toStrictEqual(Option.some(key));
  });
});
