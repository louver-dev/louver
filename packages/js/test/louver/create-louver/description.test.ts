import type { Louver } from "@louver/js";
import { Flag, createLouver } from "@louver/js";
import { describe, expect, it } from "vite-plus/test";

import { createMemory, editor } from "#test/setup/memory.ts";

interface Guest {
  readonly key: string;
  readonly plan?: "free" | "pro";
}

interface Account {
  readonly key: string;
  readonly plan: string;
  readonly groups?: readonly string[];
}

interface Visitor {
  readonly account?: Readonly<Record<"key", string>>;
}

type GeneralDescription = NonNullable<
  Parameters<typeof createLouver>[0]["user"]
>;

const checkout = Flag.boolean("checkout");

const { database } = createMemory();

const startShop = () =>
  createLouver({
    ...createMemory(),
    user: {
      country: "text",
      groups: ["beta", "staff"],
      isOwner: "boolean",
      plan: ["free", "pro"],
      seats: "number",
    },
  });

const startTeams = () =>
  createLouver({
    ...createMemory(),
    contexts: { team: { size: "number" }, user: { plan: ["free", "pro"] } },
  });

const wrongUsers = ({ forClient, get }: ReturnType<typeof startShop>) => [
  // @ts-expect-error No user has this plan.
  get(checkout, { user: { key: "ada", plan: "pr0" } }),
  // @ts-expect-error No user has this attribute.
  get(checkout, { user: { key: "ada", plam: "pro" } }),
  // @ts-expect-error One of the groups does not exist.
  get(checkout, { user: { groups: ["beta", "stuff"], key: "ada" } }),
  // @ts-expect-error This is a text and not a number.
  get(checkout, { user: { key: "ada", seats: "3" } }),
  // @ts-expect-error This is a number and not a text.
  get(checkout, { user: { country: 3, key: "ada" } }),
  // @ts-expect-error This is a text and not `true`.
  get(checkout, { user: { isOwner: "true", key: "ada" } }),
  // @ts-expect-error The key of the user is missing.
  get(checkout, { user: { plan: "pro" } }),
  // @ts-expect-error The app did not describe teams.
  get(checkout, { team: { key: "shop" } }),
  // @ts-expect-error No user has this plan.
  forClient({ user: { key: "ada", plan: "pr0" } }),
];

const wrongGroups = (
  people: ReturnType<ReturnType<typeof startShop>["as"]>
) => [
  // @ts-expect-error No user has this plan.
  people.turnOn(checkout, { where: { plan: "pr0" } }),
  // @ts-expect-error One of the plans does not exist.
  people.turnOn(checkout, { where: { plan: ["pro", "pr0"] } }),
  // @ts-expect-error No user has this attribute.
  people.turnOn(checkout, { where: [{ plan: "pro" }, { plam: "pro" }] }),
  // @ts-expect-error This is a text and not a number.
  people.serve(checkout, true, { where: { seats: "3" } }),
];

const wrongTeams = ({ as, get }: ReturnType<typeof startTeams>) => [
  // @ts-expect-error No user has this plan.
  get(checkout, { user: { key: "ada", plan: "pr0" } }),
  // @ts-expect-error This is a text and not a number.
  get(checkout, { team: { key: "shop", size: "3" } }),
  // @ts-expect-error The app did not describe devices.
  get(checkout, { device: { key: "phone" } }),
  // @ts-expect-error This is an attribute of a team and not of a user.
  as(editor).turnOn(checkout, { where: { size: 3 } }),
];

const wrongWithoutUsers = () => {
  const teams = createLouver({
    ...createMemory(),
    contexts: { team: { size: "number" } },
  });

  const empty = createLouver({ ...createMemory(), user: {} });

  return [
    // @ts-expect-error This is an attribute of a team, and nobody described the users.
    teams.as(editor).turnOn(checkout, { where: { size: 3 } }),
    // @ts-expect-error The users have no attribute.
    empty.as(editor).turnOn(checkout, { where: { plan: "pro" } }),
    // @ts-expect-error This is a text and not an object.
    empty.as(editor).turnOn(checkout, { where: "pro" }),
  ];
};

const getContext = () => ({ user: { key: "ada" } });

const wrongWithoutDescription = (
  { forClient, get }: Louver,
  {
    context,
    visitor,
  }: {
    readonly context:
      | { readonly user: Account }
      | { readonly user: Account; readonly team: { readonly size: number } };
    readonly visitor:
      | { readonly key: string }
      | { readonly key: string; readonly since: Date };
  }
) => {
  const since = { key: "ada", since: new Date() };

  return [
    // @ts-expect-error This is a date and not a text, a number or a boolean.
    get(checkout, { user: since }),
    // @ts-expect-error This is a date and not a text, a number or a boolean.
    forClient({ user: since }),
    // @ts-expect-error Some visitors have a date.
    get(checkout, { user: visitor }),
    // @ts-expect-error Some teams have no key.
    get(checkout, context),
    // @ts-expect-error The key of the user is missing.
    get(checkout, { user: { plan: "pro" } }),
    // @ts-expect-error The key is a number and not a text.
    get(checkout, { user: { key: 7 } }),
    // @ts-expect-error This is a text and not a context.
    get(checkout, "ada"),
    // @ts-expect-error This is a list and not a context.
    get(checkout, [{ key: "ada" }]),
    // @ts-expect-error This is a function, because its parentheses are missing.
    get(checkout, getContext),
  ];
};

const wrongDescriptions = () => [
  // @ts-expect-error There is no such type of an attribute.
  createLouver({ database, user: { seats: "integer" } }),
  // @ts-expect-error Every user has a key, so it is not an attribute.
  createLouver({ database, user: { key: "text" } }),
  // @ts-expect-error Only one of the two describes the users.
  createLouver({ ...createMemory(), contexts: {}, user: {} }),
];

describe("a description of the users", () => {
  it("changes only what TypeScript accepts", async () => {
    const louver = startShop();

    await louver.as(editor).turnOn(checkout, {
      where: [{ groups: "beta", plan: ["free", "pro"] }, { seats: [3, 4] }],
    });

    const answers = [
      louver.get(checkout, {
        user: {
          country: "DE",
          groups: ["beta", "staff"],
          key: "1",
          plan: "pro",
        },
      }),
      louver.get(checkout, { user: { isOwner: true, key: "2", seats: 3 } }),
      louver.get(checkout, { user: { key: "3", plan: "pro" } }),
      louver.get(checkout),
    ];

    await expect(Promise.all(answers)).resolves.toStrictEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("can name other kinds, such as a team", async () => {
    const louver = startTeams();

    await louver.as(editor).turnOn(checkout, { where: { plan: "pro" } });

    const ada = { key: "ada", plan: "pro" } as const;

    const answers = [
      louver.get(checkout, { team: { key: "shop", size: 3 }, user: ada }),
      louver.get(checkout, { user: ada }),
    ];

    await expect(Promise.all(answers)).resolves.toStrictEqual([true, true]);
  });

  it("can come from a function that returns any description", async () => {
    const user: GeneralDescription = { plan: ["free", "pro"] };
    const { get } = createLouver({ ...createMemory(), user });

    await expect(
      get(checkout, { user: { key: "ada", plan: "pro" } })
    ).resolves.toBe(false);
  });

  it("accepts a visitor without an account and without a plan", async () => {
    const visitor: Visitor = {};
    const guest: Guest = { key: "ada" };
    const { get } = startShop();
    const { get: getWithoutDescription } = createLouver(createMemory());

    const answers = [
      get(checkout, { user: visitor.account }),
      get(checkout, { user: { key: guest.key, plan: guest.plan } }),
      getWithoutDescription(checkout, { user: visitor.account }),
      getWithoutDescription(checkout, {
        user: { key: guest.key, plan: guest.plan },
      }),
    ];

    await expect(Promise.all(answers)).resolves.toStrictEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it("is not needed for an `interface` of the app", async () => {
    const account: Account = { key: "ada", plan: "pro" };
    const louver = createLouver(createMemory());

    await louver.as(editor).turnOn(checkout, { where: { plan: "pro" } });

    const contexts = [{ user: account }, { team: account }].map(
      async (context) => await louver.get(checkout, context)
    );

    await expect(Promise.all(contexts)).resolves.toStrictEqual([true, false]);
  });

  it("lets TypeScript report a wrong attribute, value and kind", () => {
    const mistakes = [
      wrongUsers,
      wrongGroups,
      wrongTeams,
      wrongWithoutUsers,
      wrongWithoutDescription,
      wrongDescriptions,
    ];

    expect(mistakes).toHaveLength(6);
  });

  it("is not needed", async () => {
    const louver: Louver = createLouver({ database });

    await louver.as(editor).turnOn(checkout, { where: { anything: 3 } });

    await expect(
      louver.get(checkout, {
        team: { key: "shop" },
        user: { anything: 3, key: "ada" },
      })
    ).resolves.toBe(true);
  });
});
