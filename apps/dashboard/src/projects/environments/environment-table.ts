import type { EnvironmentId } from "@louver/contracts/id";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { buttonLook } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import { Menu } from "@louver/ui/menu";
import { Switch } from "@louver/ui/switch";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** What a person can do with an environment. Only people who may change the settings get it. */
export interface EnvironmentControls<M> {
  readonly isBusy: (environment: typeof EnvironmentSchema.Type) => boolean;
  /** The environment whose menu is open. */
  readonly openMenu: Option.Option<EnvironmentId>;
  readonly onPick: (
    environment: typeof EnvironmentSchema.Type,
    action: "delete" | "rename"
  ) => M;
  readonly onSwitch: (
    environment: typeof EnvironmentSchema.Type,
    isOn: boolean
  ) => M;
  readonly onToggleMenu: (
    environment: typeof EnvironmentSchema.Type,
    isOpen: boolean
  ) => M;
}

/** The environments of a project, with a switch and a menu each if there are `controls`. */
export const EnvironmentTable = <M>(
  html: Html.H<M>,
  options: {
    readonly controls: EnvironmentControls<M> | undefined;
    readonly i18n: Translator;
    readonly items: readonly (typeof EnvironmentSchema.Type)[];
    readonly labelledBy: string;
  }
) => {
  const { controls, i18n, items, labelledBy } = options;
  const texts = settingsTexts(i18n);

  const adminsOnly = (environment: typeof EnvironmentSchema.Type) =>
    controls === undefined
      ? {
          text: texts.text(
            environment.adminsOnly
              ? "environments.justAdmins"
              : "environments.everyEditor"
          ),
        }
      : {
          content: Switch(html, {
            isBusy: controls.isBusy(environment),
            isOn: environment.adminsOnly,
            label: texts.text("environments.adminsOnlyIn", {
              name: environment.name,
            }),
            onToggle: (isOn) => controls.onSwitch(environment, isOn),
          }),
        };

  return Table(html, {
    labelledBy,
    actionColumn: controls === undefined ? undefined : texts.text("actions"),
    columns: [
      texts.text("environments.environment"),
      texts.text("environments.adminsOnly"),
      texts.text("createdAt"),
    ],
    rows: Arr.map(items, (environment) => ({
      action:
        controls === undefined
          ? undefined
          : Menu(html, {
              align: "end",
              isOpen: Option.contains(controls.openMenu, environment.id),
              items: [
                {
                  icon: "pencil",
                  label: texts.text("rename"),
                  value: "rename",
                },
                {
                  icon: "trash",
                  isDanger: true,
                  label: texts.text("delete"),
                  value: "delete",
                },
              ],
              key: environment.id,
              onPick: (action) => controls.onPick(environment, action),
              onToggle: (isOpen) => controls.onToggleMenu(environment, isOpen),
              trigger: html.button
                .attr(
                  "aria-label",
                  texts.text("actionsFor", { name: environment.name })
                )
                .class(buttonLook({ variant: "quiet" }))
                .children(Icon(html, "more")),
            }),
      cells: [
        adminsOnly(environment),
        { text: i18n.date(environment.createdAt) },
      ],
      key: environment.id,
      note: environment.key,
      title: environment.name,
    })),
  });
};
