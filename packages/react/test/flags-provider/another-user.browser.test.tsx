import { startServer } from "@louver/js/test-server";
import { Flag, FlagsProvider } from "@louver/react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, onTestFinished } from "vite-plus/test";

import { ShowFlag } from "#test/setup/show-flag.tsx";

const color = Flag.string("color", { default: "grey" });

const contexts = {
  ada: { user: { key: "ada" } },
  bob: { user: { key: "bob" } },
};

const shownColor = (
  <ShowFlag flag={color}>{(value) => <b>{value}</b>}</ShowFlag>
);

describe("a page that gets another user", () => {
  it.each([
    {
      keys: { ada: "page", bob: "page" },
      meanwhile: "red",
      name: "keeps the flags of the previous user",
    },
    {
      keys: { ada: "ada", bob: "bob" },
      meanwhile: "grey",
      name: "has the default values with a `key` for each user",
    },
  ])("$name until the new flags arrive", async ({ keys, meanwhile }) => {
    const server = await startServer();

    const page = document.createElement("main");
    const root = createRoot(page);

    onTestFinished(async () => {
      root.unmount();

      await server.stop();
    });

    const show = (user: "ada" | "bob") => {
      root.render(
        <FlagsProvider
          context={contexts[user]}
          key={keys[user]}
          sdkKey="key"
          url={server.url}
        >
          {shownColor}
        </FlagsProvider>
      );
    };

    show("ada");

    const ofAda = await server.stream(0);

    await ofAda.send({ flags: { color: "red" } });

    await expect.poll(() => page.textContent).toBe("red");

    show("bob");

    const ofBob = await server.stream(1);

    expect(page.textContent).toBe(meanwhile);

    await ofBob.send({ flags: { color: "blue" } });

    await expect.poll(() => page.textContent).toBe("blue");
  });
});
