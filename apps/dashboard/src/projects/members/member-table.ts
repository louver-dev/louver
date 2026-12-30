import type { ProjectRole } from "@louver/contracts/project/access";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import type { UserId } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { SelectField } from "@louver/ui/field";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type { Person } from "./person.ts";

/** What a person can do with a member. Only people who may change the settings get it. */
export interface MemberControls<M> {
  readonly isBusy: (person: Person) => boolean;
  readonly onPick: (person: Person, role: ProjectRole) => M;
  readonly onRemove: (person: Person) => M;
}

/** The name of a person, or that the person is gone. */
export const personName = (i18n: Translator, { user }: Person) =>
  Option.match(user, {
    onNone: () => settingsTexts(i18n).text("members.removedPerson"),
    onSome: ({ name }) => name,
  });

/** The people of a project with their roles. With `controls`, each member has a select for the role and a button that asks to remove them. */
export const MemberTable = <M>(
  html: Html.H<M>,
  options: {
    readonly controls: MemberControls<M> | undefined;
    readonly i18n: Translator;
    readonly items: readonly Person[];
    readonly labelledBy: string;
    /** The role that the person who looks at the table picked for themselves, while they are asked if they mean it. */
    readonly ownRole: Option.Option<ProjectRole>;
    /** The person who looks at the table. */
    readonly userId: UserId;
  }
) => {
  const { controls, i18n, items, labelledBy, ownRole, userId } = options;
  const texts = settingsTexts(i18n);
  const remove = texts.text("members.remove");

  const roleCell = (person: Person) =>
    Option.match(person.role, {
      onNone: () => ({ text: texts.text("members.owner") }),
      onSome: (role) =>
        controls === undefined
          ? { text: texts.text(`members.roles.${role}`) }
          : {
              content: SelectField(html, {
                isBusy: controls.isBusy(person),
                isLabelHidden: true,
                items: Arr.map(ProjectRoleSchema.literals, (value) => ({
                  label: texts.text(`members.roles.${value}`),
                  value,
                })),
                key: person.id,
                label: texts.text("members.roleOf", {
                  name: personName(i18n, person),
                }),
                onPick: (picked) => controls.onPick(person, picked),
                value:
                  person.id === userId
                    ? Option.getOrElse(ownRole, () => role)
                    : role,
              }),
            },
    });

  return Table(html, {
    labelledBy,
    actionColumn: controls === undefined ? undefined : remove,
    columns: [texts.text("members.person"), texts.text("members.role")],
    rows: Arr.map(items, (person) => {
      const name = personName(i18n, person);

      return {
        action:
          controls === undefined || Option.isNone(person.role)
            ? undefined
            : Button(html, {
                isDanger: true,
                onPress: controls.onRemove(person),
                variant: "quiet",
              })
                .attr("aria-label", `${remove}: ${name}`)
                .children(remove),
        cells: [roleCell(person)],
        key: person.id,
        note: Option.match(person.user, {
          onNone: () => texts.text("members.removedPersonNote"),
          onSome: ({ email }) => email,
        }),
        title:
          person.id === userId ? texts.text("members.you", { name }) : name,
      };
    }),
  });
};
