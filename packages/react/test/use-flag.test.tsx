import { Flag, FlagsProvider, TestFlagsProvider, useFlag } from "@louver/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { ShowFlag } from "#test/setup/show-flag.tsx";

const checkout = Flag.boolean("checkout", { default: false });
const color = Flag.string("color", { default: "grey" });

const Shop = () => (
  <p>
    {useFlag(checkout) ? "new" : "old"} {useFlag(color)}
  </p>
);

const isText = (value: unknown): value is string => typeof value === "string";

const limit = Flag.make("limit", {
  default: 1,
  schema: {
    "~standard": {
      validate: (value) =>
        isText(value)
          ? { value: Number(value) }
          : { issues: [{ message: "not a string" }] },
    },
  },
});

const evaluated = { flags: { checkout: true } };

const fixed = [
  [color, "red"],
  [limit, 5],
] as const;

describe(useFlag, () => {
  it("renders on a server with the values that the server evaluated", () => {
    const html = renderToStaticMarkup(
      <FlagsProvider
        initial={evaluated}
        sdkKey="key"
        url="https://louver.example"
      >
        <Shop />
      </FlagsProvider>
    );

    expect(html).toContain("new grey");
  });

  it("has fixed values in a test", () => {
    const html = renderToStaticMarkup(
      <TestFlagsProvider values={fixed}>
        <Shop />
        <ShowFlag flag={limit}>{(value) => <b>{`limit ${value}`}</b>}</ShowFlag>
      </TestFlagsProvider>
    );

    expect(html).toContain("old red");
    expect(html).toContain("limit 5");
  });

  it("says what is missing without a provider", () => {
    expect(() => renderToStaticMarkup(<Shop />)).toThrow(
      "useFlag needs a <FlagsProvider> around the component"
    );
  });
});
