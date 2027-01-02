import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import { TabLinks } from "@louver/ui/tab-links";
import * as Arr from "effect/Array";
import * as Struct from "effect/Struct";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { guardedSection } from "#dashboard/components/page-state/guarded-section.ts";
import { Page } from "#dashboard/components/page.ts";
import { AttributesPart } from "#dashboard/projects/attributes/attributes-part.ts";
import { ProjectPart } from "#dashboard/projects/details/project-part.ts";
import { EnvironmentsPart } from "#dashboard/projects/environments/environments-part.ts";
import { MembersPart } from "#dashboard/projects/members/members-part.ts";
import { SdkKeysAt } from "#dashboard/projects/sdk-keys/sdk-keys-at.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { ProjectContents } from "./project-contents.ts";

const searchOf = {
  attributes: { view: "attributes" },
  environments: {},
  members: { view: "members" },
  project: { view: "project" },
  "sdk-keys": { view: "sdk-keys" },
} as const;

const parts = [
  "environments",
  "sdk-keys",
  "attributes",
  "members",
  "project",
] as const;

/** What stands in `SettingsPage` when its data is there: links to the parts, and the part of the address. */
export const SettingsContent = <M>(
  html: Html.H<M>,
  options: {
    /** Counts up when the person tries again after a crash of a part. */
    readonly attempt: number;
    readonly canEdit: boolean;
    readonly canManage: boolean;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly i18n: Translator;
    readonly onRetry: M;
    readonly project: typeof ProjectSchema.Type;
    readonly route: ReturnType<typeof AppRoute.Settings>;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { attempt, canEdit, canManage, i18n, onRetry, project, route } =
    options;

  const { params, search } = route;
  const { view = "environments" } = search;
  const texts = settingsTexts(i18n);

  const guarded = <R>(section: View.Child<M, R>) =>
    guardedSection(html, section, { attempt, onRetry });

  const part = {
    attributes: () =>
      guarded(
        AttributesPart(html, {
          key: view,
          props: { canEdit, project, route },
        })
      ),
    environments: () =>
      guarded(
        EnvironmentsPart(html, {
          key: view,
          props: { canManage, project },
        })
      ),
    members: () =>
      guarded(
        MembersPart(html, {
          key: view,
          props: { canManage, project, route, user: options.user },
        })
      ),
    project: () =>
      guarded(
        ProjectPart(html, {
          key: view,
          props: { canManage, project },
          slots: { contents: ProjectContents(html, { props: { project } }) },
        })
      ),
    "sdk-keys": () =>
      guarded(
        SdkKeysAt(html, {
          key: view,
          props: {
            canManage,
            project,
            route,
            environments: options.environments,
          },
        })
      ),
  }[view];

  return Page(html, {
    children: [
      TabLinks(html, {
        items: Arr.map(parts, (one) => ({
          href: AppRoute.Settings.href({
            params,
            search: { ...Struct.pick(search, ["env"]), ...searchOf[one] },
          }),
          isCurrent: one === view,
          label: texts.text(`part.${one}`),
        })),
        label: texts.text("parts"),
      }),
      !(view === "attributes" ? canEdit : canManage) &&
        html.p
          .class("mt-5 max-w-[68ch] text-pretty text-soft")
          .children(
            texts.text(
              view === "attributes" ? "attributes.readOnly" : "readOnly"
            )
          ),
      part(),
    ],
    title: texts.text("title"),
  });
};
