import { Flag, FlagsProvider, TestFlagsProvider, useFlag } from "@louver/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

const checkout = Flag.boolean("checkout", { default: false });
const color = Flag.string("color", { default: "grey" });

const Shop = () => (
  <p>
    {useFlag(checkout) ? "new" : "old"} {useFlag(color)}
  </p>
);

describe(useFlag, () => {
  it("renders on a server with the values that the server evaluated", () => {
    const html = renderToStaticMarkup(
      <FlagsProvider
        initial={{ flags: { checkout: true }, version: 1 }}
        sdkKey="key"
        url="https://louver.example"
      >
        <Shop />
      </FlagsProvider>
    );

    expect(html).toBe("<p>new grey</p>");
  });

  it("has fixed values in a test", () => {
    const html = renderToStaticMarkup(
      <TestFlagsProvider values={[[color, "red"]]}>
        <Shop />
      </TestFlagsProvider>
    );

    expect(html).toBe("<p>old red</p>");
  });

  it("says what is missing without a provider", () => {
    expect(() => renderToStaticMarkup(<Shop />)).toThrow(
      "useFlag needs a <FlagsProvider> around the component"
    );
  });
});
