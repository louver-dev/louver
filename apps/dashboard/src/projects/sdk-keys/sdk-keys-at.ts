import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ProjectSchema } from "@louver/contracts/project/project";
import { LinkButton } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";

import { Empty } from "#dashboard/components/placeholder/empty.ts";
import { MissingEnvironment } from "#dashboard/projects/components/missing-environment.ts";
import { environmentAt } from "#dashboard/projects/environment-at.ts";
import { EnvironmentLinks } from "#dashboard/projects/environment-links.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { SdkKeysPart } from "./sdk-keys-part.ts";

/**
 * The SDK keys of the environment with the key `env` from the address, or of the first one, with
 * links to the other environments.
 */
export const SdkKeysAt = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "SdkKeysAt",
  props: Schema.Struct({
    canManage: Schema.Boolean,
    env: Schema.optional(EntityKeySchema),
    environments: Schema.Array(EnvironmentSchema),
    project: ProjectSchema,
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { canManage, env, environments, project } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);
    const params = { projectKey: project.key };

    if (!Arr.isReadonlyArrayNonEmpty(environments)) {
      return Empty(html, {
        action: [
          LinkButton(html, {
            href: AppRoute.Settings.href({ params }),
          }).children(texts.text("sdkKeys.toEnvironments")),
        ],
        lead: texts.text("sdkKeys.noEnvironment"),
        title: texts.text("sdkKeys.title"),
      });
    }

    const hrefOf = (key: EntityKey) =>
      AppRoute.Settings.href({
        params,
        search: { env: key, view: "sdk-keys" },
      });

    return Option.match(environmentAt(environments, env), {
      onNone: () => {
        const { key, name } = Arr.headNonEmpty(environments);

        return MissingEnvironment(html, {
          props: {
            environmentKey: env ?? key,
            href: hrefOf(key),
            otherName: name,
          },
        });
      },
      onSome: (environment) =>
        html.div.class("mt-6").children(
          EnvironmentLinks(html, {
            environments,
            hrefOf,
            i18n,
            current: environment,
          }),
          SdkKeysPart(html, {
            key: environment.id,
            props: { canManage, environment },
          })
        ),
    });
  },
});
