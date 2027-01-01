import { createLouver } from "@louver/js";
import { Flag, FlagsProvider } from "@louver/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { flagTable } from "#test/setup/flag-table.ts";
import { ShowFlag } from "#test/setup/show-flag.tsx";

const color = Flag.string("color", { default: "grey" });

interface Account {
  readonly key: string;
  readonly plan: string;
}

const ada: Account = { key: "ada", plan: "pro" };

const context = { user: ada };

const withDate = { user: { key: "ada", since: new Date() } };

const Wrong = () => (
  <FlagsProvider
    // @ts-expect-error This is a date and not a text, a number or a boolean.
    context={withDate}
    sdkKey=""
    url=""
  >
    {[]}
  </FlagsProvider>
);

describe("the first render on the server of an app", () => {
  it("has the values from its database for this user", async () => {
    const louver = createLouver({ database: flagTable });
    const people = louver.as({ id: "17", role: "editor" });

    await people.changeFlag(color, (flag) => ({ ...flag, clientSide: true }));

    await people.serve(color, "red", { where: { plan: "pro" } });

    const initial = await louver.forClient(context);

    const page = renderToString(
      <FlagsProvider
        context={context}
        initial={initial}
        sdkKey="key"
        url="https://shop.example"
      >
        <ShowFlag flag={color}>{(value) => <b>{value}</b>}</ShowFlag>
      </FlagsProvider>
    );

    expect(page).toContain("red");
  });

  it("needs a context that TypeScript accepts", () => {
    expect(Wrong).toBeTypeOf("function");
  });
});
