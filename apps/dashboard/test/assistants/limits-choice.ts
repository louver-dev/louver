import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { bakery, kiosk } from "#test/setup/kiosk.ts";
import { claudeTwice, releaseToken } from "#test/setup/louver/access.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { withArcades } from "#test/setup/pages/project-list.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;

/** What is in the form for limits, or in the one for a new token. */
export const inDialog = Locator.inside(
  role("dialog", { name: /^(?:Change what|Create)/u })
);

/** The check mark for all projects. */
export const allProjects = role("checkbox", { name: /^All projects/u });

/** The projects to choose from. */
export const project = inDialog(
  role("checkbox", { name: /^(?:Arcade|Kiosk)/u })
);

/** The search in the projects. */
export const search = inDialog(role("searchbox", { name: "Search projects" }));

/** The button that saves the limits. */
export const save = inDialog(button("Save"));

/** A field of the form, whose label has this text. */
export const field = (label: string) =>
  inDialog(HtmlLocator.label(label, { exact: false }));

/** The button that opens the limits of the release token, which says what it can do. */
export const ofRelease = (access: string) =>
  button(`Change what Release script can do: ${access}`);

/** The same for one of two connections of Claude Code. */
export const ofClaude = (number: "1" | "2", access: string) =>
  button(`Change what Claude Code ${number} can do: ${access}`);

/** The page of a person with two projects, two assistants and a token. */
export const connected = browserAt("/assistants", {
  access: { assistants: claudeTwice, tokens: [releaseToken] },
  isSignedIn: true,
  projects: [kiosk, bakery],
});

/** The project with this `name`. */
export const named = (name: string) =>
  inDialog(role("checkbox", { name: new RegExp(`^${name}(?: |$)`, "u") }));

/** The button that opens the limits of the token, which says what it can `reach`. */
export const change = (reach: string) => ofRelease(`Read only, ${reach}`);

/** Opens the limits of a token that can use Kiosk. */
export const openChoice = Effect.tap(openApp, (app) =>
  app.click(change("Kiosk"))
);

/** A person with Kiosk and so many `arcades`, and a token that can use the `chosen` projects. The person has no role in the `hidden` ones. */
export const atStart = (
  arcades: number,
  options: {
    readonly chosen?: readonly (typeof ProjectSchema.Type)[];
    readonly hidden?: readonly (typeof ProjectSchema.Type)[];
  } = {}
) => {
  const { chosen = [kiosk], hidden = [] } = options;
  const start = withArcades(arcades);

  return browserAt("/assistants", {
    ...start,
    access: {
      tokens: [
        Struct.assign(releaseToken, {
          limits: {
            projects: Arr.map(chosen, ({ id }) => id),
            readOnly: true,
          } as const,
        }),
      ],
    },
    members: Arr.filter(
      start.members,
      ({ projectId }) => !Arr.some(hidden, ({ id }) => id === projectId)
    ),
  });
};

/** The line that says how many projects are chosen. Screen readers say it when it changes. */
export const count = (words: string) =>
  inDialog(Locator.and(role("status"), Locator.text(words)));

/** The limits that the token has on the server. */
export const savedLimits = asSomebodyElse((louver) =>
  louver["accessTokens.page"]({ query: "", rows: 50 })
).pipe(
  Effect.map((page) =>
    "rows" in page ? Arr.map(page.rows, ({ limits }) => limits) : []
  )
);

/** What the form says when the person presses Save before the answer about the chosen projects arrives. */
export const tooEarly = Locator.text(
  "Louver is still checking which projects you can see. Try again in a moment."
);

/** What the form says when the person cannot see one of the chosen projects. */
export const hiddenNote = Locator.text(
  "One chosen project is not visible to you at the moment."
);

/** What the form says when the person cannot see some of the chosen projects. */
export const hiddenNotes = Locator.text(/not visible to you at the moment\.$/u);
