import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { LinkButton } from "@louver/ui/button";
import * as Html from "effect/ui/html/Html";

import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Says that a new environment is ready. Focus it after the dialog closed, so that the links are next. */
export const NextStepText = Html.ref("EnvironmentReady", "p");

/** What to do after there is a new environment: create flags, and a key for the app that reads them. */
export const NextStep = <M>(
  html: Html.H<M>,
  options: {
    readonly environment: typeof EnvironmentSchema.Type;
    readonly i18n: Translator;
    readonly project: typeof ProjectSchema.Type;
  }
) => {
  const { environment, i18n, project } = options;
  const { key: env, name } = environment;
  const params = { projectKey: project.key };
  const texts = settingsTexts(i18n);

  return html.div
    .class("mt-4 max-w-230 rounded-lg border border-edge bg-panel p-4")
    .children(
      html.p
        .ref(NextStepText)
        .attr("tabindex", "-1")
        .class("text-pretty wrap-anywhere outline-none")
        .children(texts.text("environments.ready", { name })),
      html.div.class("mt-3 flex flex-wrap gap-2").children(
        LinkButton(html, {
          href: AppRoute.Flags.href({ params, search: { env } }),
          variant: "primary",
        }).children(texts.text("environments.toFlags")),
        LinkButton(html, {
          href: AppRoute.Settings.href({
            params,
            search: { env, view: "sdk-keys" },
          }),
        }).children(texts.text("environments.toKeys"))
      )
    );
};
