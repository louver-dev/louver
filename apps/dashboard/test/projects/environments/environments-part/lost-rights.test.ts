import { layer } from "@effect/vitest";
import { SaveCookie } from "@louver/i18n/save-cookie";
import * as Effect from "effect/Effect";
import * as Component from "effect/ui/Component";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";

import { EnvironmentsPart } from "#dashboard/projects/environments/environments-part.ts";
import { preferencesAddress } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import { Queries } from "#dashboard/workspace/queries.ts";
import { browserAt } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { button, menuItem } from "#test/setup/pages/by-name.ts";

const english = { language: "en", timeZone: "UTC" } as const;

const Part = Component.provide(EnvironmentsPart, [
  { props: () => english, provider: Texts },
]).pipe(Component.provide([Queries, SaveCookie.layer(preferencesAddress)]));

layer(browserAt("/", { isSignedIn: true }))(
  "environments of a person who loses the rights and gets them back",
  (it) => {
    it.effect("have no open menu", () =>
      Effect.gen(function* () {
        const owner = { canManage: true, project: kiosk };
        const play = yield* HtmlPlay.make(Part, owner);
        const menu = button("Actions for Staging");

        yield* play.click(menu);

        yield* play.expect(menuItem("Rename")).toExist();

        play.root.setProps({ ...owner, canManage: false });

        yield* play.expect(menu).toBeAbsent();

        play.root.setProps(owner);

        yield* play.expect(menu).toExist();

        yield* play.expect(menuItem("Rename")).toBeAbsent();
      })
    );
  }
);
