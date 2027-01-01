import { layer, vi } from "@effect/vitest";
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

  it.effect("says nothing about the copy of another text", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CopyText, props);

      yield* play.click(button);

      play.root.setProps({ ...props, value: "old-checkout" });

      yield* play.expect(HtmlLocator.role("status")).toHaveText("");
    })
  );

  it.effect("says nothing when the browser copies a text too late", () =>
    Effect.gen(function* () {
      const isCopied = Promise.withResolvers<undefined>();

      yield* Effect.acquireRelease(
        Effect.sync(() =>
          vi.stubGlobal("navigator", {
            clipboard: { writeText: () => isCopied.promise },
          })
        ),
        () => Effect.sync(() => vi.unstubAllGlobals())
      );

      const play = yield* HtmlPlay.make(CopyText, props);

      yield* play.click(button);

      play.root.setProps({ ...props, value: "old-checkout" });

      isCopied.resolve(undefined);

      yield* play.expect(HtmlLocator.role("status")).toHaveText("");

      yield* play.click(
        HtmlLocator.role("button", { name: "Copy the key: old-checkout" })
      );

      yield* play.expect(HtmlLocator.role("status")).toHaveText("Copied");
    })
  );
});
