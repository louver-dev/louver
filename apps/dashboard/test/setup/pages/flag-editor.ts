import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

const { role } = HtmlLocator;

/** The switch that turns the flag on and off in the shown environment. */
export const flagSwitch = role("switch", { name: "The flag is on" });

/** The mark at the shown environment that says that it has a draft. */
export const currentDraft = Locator.text("Draft").pipe(
  Locator.inside(role("navigation", { name: "Environment" })),
  Locator.and(
    Locator.not(
      Locator.text("Draft").pipe(Locator.inside(Locator.className("hidden")))
    )
  )
);
