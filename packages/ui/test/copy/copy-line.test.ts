import { layer } from "@effect/vitest";
import { CopyLine } from "@louver/ui/copy-line";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";

const props = {
  hint: "You see it only now.",
  id: "token",
  label: "Token",
  startsFocused: true,
  texts: {
    copied: "Copied",
    copy: "Copy",
    failed: "Copy it with the keyboard.",
  },
  value: Redacted.make("louver_token_example"),
};

const button = HtmlLocator.role("button", { name: "Copy: Token" });
const news = HtmlLocator.role("status");
const text = HtmlLocator.label("Token");

layer(TestHost.layer(), { buildPerTest: true })("CopyLine", (it) => {
  it.effect("selects the text if the browser does not allow the copy", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CopyLine, props);

      yield* play.expect(button).toBeFocused();

      yield* play.expect(news).toHaveText("");

      yield* play.click(button);

      yield* play.expect(news).toHaveText("Copy it with the keyboard.");

      yield* play.expect(text).toBeFocused();
    })
  );

  it.effect("shows all lines of a list", () =>
    Effect.gen(function* () {
      const codes = "first-code\nsecond-code";
      const play = yield* HtmlPlay.make(CopyLine, { ...props, value: codes });

      yield* play.expect(text).toHaveValue(codes);

      yield* play.expect(text).toHaveAttribute("rows", "2");

      yield* play.click(button);

      yield* play.expect(text).toBeFocused();
    })
  );
});
