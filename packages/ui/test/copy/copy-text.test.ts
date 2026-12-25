import { layer } from "@effect/vitest";
import { CopyText } from "@louver/ui/copy-text";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";

const props = {
  texts: {
    copied: "Copied",
    copy: "Copy the key",
    failed: "Select the key to copy it.",
  },
  value: "new-checkout",
};

const button = HtmlLocator.role("button", {
  name: "Copy the key: new-checkout",
});

layer(TestHost.layer(), { buildPerTest: true })("CopyText", (it) => {
  it.effect("says so if the browser does not allow the copy", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CopyText, props);

      yield* play.click(button);

      yield* play
        .expect(HtmlLocator.role("status"))
        .toHaveText("Select the key to copy it.");
    })
  );
});
