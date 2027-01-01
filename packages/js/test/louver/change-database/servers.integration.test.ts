import { describe, expect, it } from "vite-plus/test";

import { recordServers } from "#test/setup/saved-flags-trace.ts";

describe("changes of several servers at the same time", () => {
  it("follow the model, and all arrive", async () => {
    const servers = ["ann", "bob", "cem"];

    const { arrived, trace } = await recordServers(servers);

    await expect(trace).toConformTo("spec/saved-flags.spock", {
      maxStutters: 0,
      model: "compares",
      requireActions: ["load", "save"],
      requireFields: ["outcome", "saved"],
    });

    expect(arrived.toSorted()).toStrictEqual(servers);
  });
});
