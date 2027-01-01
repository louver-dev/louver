import { fc, it } from "@fast-check/vitest";
import { Flag } from "@louver/js";
import type { Editor } from "@louver/js/types";
import { describe, expect } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { useFakeTime } from "#test/setup/database.ts";
import { followFlags, followRules } from "#test/setup/handler/sdk.ts";
import {
  askForFlags,
  askForRules,
  openShop,
} from "#test/setup/handler/shop.ts";

const size = Flag.string("size", { default: "s" });
const flag = fc.constantFrom(color, size);
const ada = { user: { key: "ada" } };

const forTesters = {
  conditions: [{ negate: false, segment: "testers", type: "segment" }],
  id: "testers",
  serve: { type: "variant", variant: "red" },
} as const;

const change = fc.oneof(
  fc
    .record({ clientSide: fc.boolean(), flag })
    .map((given) => async (people: Editor) => {
      await people.changeFlag(given.flag, (saved) => ({
        ...saved,
        clientSide: given.clientSide,
      }));
    }),
  fc
    .record({
      flag,
      percent: fc.constantFrom(0, 50, 100),
      value: fc.constantFrom("red", "blue"),
    })
    .map(({ percent, value, ...given }) => async (people: Editor) => {
      await people.serve(given.flag, value, { percent, replace: true });
    }),
  fc
    .record({ flag, keys: fc.subarray(["ada", "ben"], { minLength: 1 }) })
    .map(({ keys, ...given }) => async (people: Editor) => {
      await people.serve(given.flag, "red", { replace: true, users: [] });

      await people.changeSegment("testers", (segment) => ({
        ...segment,
        included: [{ keys, kind: "user" }],
      }));

      await people.changeFlag(given.flag, (saved) => ({
        ...saved,
        clientSide: true,
        rules: [forTesters],
      }));
    }),
  fc.subarray(["ada", "ben"]).map((keys) => async (people: Editor) => {
    await people.changeSegment("testers", (segment) => ({
      ...segment,
      included: [{ keys, kind: "user" }],
    }));
  }),
  fc.constant(async (people: Editor) => {
    await people.changeSegment("testers", (segment) => segment);
  }),
  flag.map((given) => async (people: Editor) => {
    await people.deleteFlag(given);
  }),
  fc.constant(async (people: Editor) => {
    await people.deleteFlag(color);

    await people.deleteFlag(size);

    await people.deleteSegment("testers");
  })
);

describe("an SDK that applies each update", () => {
  it.prop([
    fc.array(fc.record({ change, isRead: fc.boolean() }), { maxLength: 8 }),
  ])(
    "has the same flags as the app, however late it reads",
    async (changes) => {
      useFakeTime();

      const { client, louver, people, rules, server } = await openShop();

      await people.changeSegment("one", (segment) => segment);

      await people.changeSegment("two", (segment) => segment);

      await people.changeSegment("three", (segment) => segment);

      const page = followFlags(await askForFlags(louver, client, ada));

      const service = followRules(await askForRules(louver, server));

      const catchUp = async () => {
        await page.catchUp();

        await service.catchUp();
      };

      const makeNext = async ([next, ...others]: Readonly<typeof changes>) => {
        await next?.change(people);

        await (next?.isRead === false ? undefined : catchUp());

        await (next === undefined ? undefined : makeNext(others));
      };

      await makeNext(changes);

      expect(page.state()).toStrictEqual(await louver.forClient(ada));

      expect(service.state()).toStrictEqual(rules());
    }
  );
});
