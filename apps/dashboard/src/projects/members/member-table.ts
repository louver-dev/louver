import type { MemberRow } from "@louver/contracts/list/users/members";
import type { ProjectRole } from "@louver/contracts/project/access";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import type { UserId } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { SelectField } from "@louver/ui/field";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { MoreRows } from "#dashboard/projects/components/more-rows.ts";
import type { ShownMembersSchema } from "#dashboard/projects/queries/project/list-members.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const NextMember = Html.ref("NextMember", "th");

/** Moves the focus to the member at `firstNew`. */
export const focusMember = HtmlCommand.Focus.make({ ref: NextMember }).pipe(
  Command.asNoop
);

/** What a person can do with a member. Only people who may change the settings get it. */
export interface MemberControls<M> {
  readonly isBusy: (person: MemberRow) => boolean;
  readonly onPick: (person: MemberRow, role: ProjectRole) => M;
  readonly onRemove: (person: MemberRow) => M;
}

/** The name of a person, or that the person is gone. */
export const personName = (i18n: Translator, { user }: MemberRow) =>
  Option.match(user, {
    onNone: () => settingsTexts(i18n).text("members.removedPerson"),
    onSome: ({ name }) => name,
  });

/**
 * The people of a project with their roles. With `controls`, each member has a select for the role and
 * a button that asks to remove them. The `page` has only the first people, and the table asks for more
 * before a person sees the end of them.
 */
export const MemberTable = <M>(
  html: Html.H<M>,
  options: {
    readonly controls: MemberControls<M> | undefined;
    /** Which of all people in the table the focus goes to with `focusMember`. */
    readonly firstNew: number | undefined;
    readonly i18n: Translator;
    readonly labelledBy: string;
    /** The focus has to go to the person at this place. */
    readonly onFocus: (place: number) => M;
    /** The table needs more people. It can come several times. */
    readonly onMore: M;
    /** The role that the person who looks at the table picked for themselves, while they are asked if they mean it. */
    readonly ownRole: Option.Option<ProjectRole>;
    readonly page: typeof ShownMembersSchema.Type;
    /** The person who looks at the table. */
    readonly userId: UserId;
  }
) => {
  const { controls, firstNew, i18n, labelledBy, ownRole, page, userId } =
    options;

  const { count, rows } = page;
  const texts = settingsTexts(i18n);
  const remove = texts.text("members.remove");

  const roleCell = (person: MemberRow) =>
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

  return html.div.class("@container kept-height").children(
    Table(html, {
      count,
      labelledBy,
      actionColumn: controls === undefined ? undefined : remove,
      columns: [texts.text("members.person"), texts.text("members.role")],
      rows: Arr.map(rows, (person, place) => {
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
          nameRef: place === firstNew ? NextMember : undefined,
          title:
            person.id === userId ? texts.text("members.you", { name }) : name,
        };
      }),
    }),
    MoreRows(html, {
      page,
      end: texts.text("members.mostShown", { rows: i18n.number(rows.length) }),
      more: texts.text("members.more"),
      onFocus: options.onFocus,
      onMore: options.onMore,
      rowLook:
        controls === undefined
          ? "text-[3.6875rem] @max-2xl:text-[5.1875rem]"
          : "text-[3.6875rem] @max-2xl:text-[7.6875rem]",
    })
  );
};
