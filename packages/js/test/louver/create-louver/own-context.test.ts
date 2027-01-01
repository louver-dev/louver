import type { Louver } from "@louver/js";
import { Flag } from "@louver/js";
import { describe, expect, it } from "vite-plus/test";

import { connect } from "#test/setup/handler/connect.ts";
import { serveHandler } from "#test/setup/handler/serve.ts";
import { openShop } from "#test/setup/handler/shop.ts";

interface User {
  readonly groups: readonly string[];
  readonly key: string;
}

const checkout = Flag.boolean("checkout");

const openWithFlag = async () => {
  const shop = await openShop();

  await shop.people.turnOn(checkout, {
    users: ["ada"],
    where: { groups: "beta" },
  });

  await shop.people.changeFlag(checkout, (flag) => ({
    ...flag,
    clientSide: true,
  }));

  return shop;
};

const sources: readonly {
  readonly from: string;
  readonly open: () => Promise<Pick<Louver, "forClient" | "get">>;
}[] = [
  {
    from: "a database",
    open: async () => {
      const { startOther } = await openWithFlag();

      return startOther();
    },
  },
  {
    from: "a server",
    open: async () => {
      const { louver, server } = await openWithFlag();

      return connect(await serveHandler(louver), server).louver;
    },
  },
];

class Account {
  readonly login = "ada";

  get key() {
    return this.login;
  }
}

const hidden = Object.defineProperty(
  { groups: ["beta"], key: "bob" },
  "groups",
  { enumerable: false }
);

const unusualUsers = [
  { user: new Account(), what: "an object of a class" },
  { user: hidden, what: "an object with a hidden attribute" },
  { user: new Proxy({ groups: ["beta"], key: "bob" }, {}), what: "a `Proxy`" },
];

const users = [
  { part: "the key", user: { groups: ["other"], key: "ada" } },
  { part: "a list", user: { groups: ["beta"], key: "bob" } },
];

const callAndChange = async <Value>(
  { groups, key }: User,
  call: (context: { readonly user: User }) => Promise<Value>
) => {
  const user = { groups: [...groups], key };
  const value = call({ user });

  user.key = "eve";

  user.groups[0] = "other";

  return await value;
};

describe.each(sources)(
  "an app that changes its own object after the call, with flags from $from",
  ({ open }) => {
    it.each(users)(
      "gets the flags of the user from the call, if it changes $part",
      async ({ user }) => {
        const { get } = await open();

        const { forClient } = await open();

        const readValue = async () =>
          await callAndChange(
            user,
            async (context) => await get(checkout, context)
          );

        const readAll = async () => await callAndChange(user, forClient);

        const whileLoading = [await readValue(), await readAll()];

        const afterwards = [await readValue(), await readAll()];

        expect(whileLoading).toStrictEqual([
          true,
          { flags: { checkout: true } },
        ]);

        expect(afterwards).toStrictEqual(whileLoading);
      }
    );
  }
);

const keyOfAda = {
  attribute: "key",
  kind: "user",
  negate: false,
  test: { operator: "in", values: ["ada"] },
  type: "attribute",
} as const;

describe("the first call, which waits, and the next one, which does not", () => {
  it.each(unusualUsers)("return the same value for $what", async ({ user }) => {
    const { people, startOther } = await openShop();

    await people.turnOn(checkout, { where: { groups: "beta" } });

    await people.changeFlag(checkout, (flag) => ({
      ...flag,
      rules: [
        ...flag.rules,
        {
          conditions: [keyOfAda],
          id: "ada",
          serve: { type: "variant", variant: "on" },
        },
      ],
    }));

    const { get } = startOther();

    const first = await get(checkout, { user });

    const next = await get(checkout, { user });

    expect([first, next]).toStrictEqual([true, true]);
  });
});
