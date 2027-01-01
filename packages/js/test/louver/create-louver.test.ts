import { Flag, createLouver } from "@louver/js";
import { describe, expect, it } from "vite-plus/test";

import { color } from "#test/setup/any-client.ts";
import { savedColor, startLouver } from "#test/setup/database.ts";

describe(createLouver, () => {
  it("has the value for the user, and the default value for a flag that nobody saved", async () => {
    const saved = savedColor("red");

    const targets = [{ keys: ["ada"], kind: "user", variant: "second" }];

    const variants = [
      ...saved.flags.color.variants,
      { id: "second", value: "blue" },
    ];

    const { louver } = startLouver({
      ...saved,
      flags: { color: { ...saved.flags.color, targets, variants } },
    });

    await expect(louver.get(color)).resolves.toBe("red");

    await expect(louver.get(color, { user: { key: "ada" } })).resolves.toBe(
      "blue"
    );

    await expect(louver.get(Flag.boolean("beta"))).resolves.toBe(false);
  });

  it("has the default value for a value that the flag does not accept, but null can be a value", async () => {
    const saved = savedColor("red");

    const { louver } = startLouver({
      ...saved,
      flags: {
        color: {
          ...saved.flags.color,
          variants: [{ id: "first", value: null }],
        },
      },
    });

    const banner = Flag.make<string | null>("color", {
      default: "Welcome",
      schema: { "~standard": { validate: () => ({ value: null }) } },
    });

    await expect(louver.get(color)).resolves.toBe("grey");

    await expect(louver.get(banner)).resolves.toBeNull();
  });

  it("gives a browser only the flags for browsers", async () => {
    const saved = savedColor("red");
    const secret = { ...saved.flags.color, clientSide: false };

    const { louver } = startLouver({
      ...saved,
      flags: { ...saved.flags, secret },
    });

    await expect(louver.forClient()).resolves.toStrictEqual({
      flags: { color: "red" },
    });
  });
});
