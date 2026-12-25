import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import { TabLinks } from "@louver/ui/tab-links";
import * as Arr from "effect/Array";
import * as Struct from "effect/Struct";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { guardedSection } from "../../components/page-state/guarded-section.ts";
import { Page } from "../../components/page.ts";
import { ProjectPart } from "../../projects/details/project-part.ts";
import { EnvironmentsPart } from "../../projects/environments/environments-part.ts";
import { MembersPart } from "../../projects/members/members-part.ts";
import { SdkKeysAt } from "../../projects/sdk-keys/sdk-keys-at.ts";
import { AppRoute } from "../../routes.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import type { Translator } from "../../texts/i18n.ts";
import { ProjectContents } from "./project-contents.ts";

type DeletedId = (
  | typeof EnvironmentSchema.Type
  | typeof ProjectSchema.Type
)["id"];

const searchOf = {
  environments: {},
  members: { view: "members" },
  project: { view: "project" },
  "sdk-keys": { view: "sdk-keys" },
} as const;

const parts = ["environments", "sdk-keys", "members", "project"] as const;

/** What stands in `SettingsPage` when its data is there: links to the parts, and the part of the address. */
export const SettingsContent = <M>(
  html: Html.H<M>,
  options: {
    /** Counts up when the person tries again after a crash of a part. */
    readonly attempt: number;
    readonly canManage: boolean;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly i18n: Translator;
    /** The environment or the project with this id is gone, or the person left the project. */
    readonly onDeleted: (id: DeletedId) => M;
    readonly onRetry: M;
    readonly project: typeof ProjectSchema.Type;
    readonly route: ReturnType<typeof AppRoute.Settings>;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { attempt, canManage, i18n, onDeleted, onRetry, project, route } =
    options;

  const { params, search } = route;
  const { view = "environments" } = search;
  const texts = settingsTexts(i18n);
  const onLeft = onDeleted(project.id);

  const guarded = <R>(section: View.Child<M, R>) =>
    guardedSection(html, section, { attempt, onRetry });

  const part = {
    environments: () =>
      guarded(
        EnvironmentsPart(html, {
          key: view,
          onEmit: { Deleted: ({ id }) => onDeleted(id) },
          props: { canManage, project },
        })
      ),
    members: () =>
      guarded(
        MembersPart(html, {
          key: view,
          onEmit: { Left: () => onLeft },
          props: { canManage, project, user: options.user },
        })
      ),
    project: () =>
      guarded(
        ProjectPart(html, {
          key: view,
          onEmit: { Deleted: () => onLeft },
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
            env: search.env,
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
      !canManage &&
        html.p
          .class("mt-5 max-w-[68ch] text-pretty text-soft")
          .children(texts.text("readOnly")),
      part(),
    ],
    title: texts.text("title"),
  });
};
