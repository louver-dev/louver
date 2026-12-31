import type { UserRowSchema } from "@louver/contracts/list/users/answer";
import type { UserId } from "@louver/contracts/user/user";
import { IconButton } from "@louver/ui/button";
import { Menu } from "@louver/ui/menu";
import type { MenuItem } from "@louver/ui/menu";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { MoreRows } from "#dashboard/projects/components/more-rows.ts";
import type { ShownUsersSchema } from "#dashboard/projects/queries/project/list-users.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { rightsOf } from "./rights.ts";

/** What the menu of a user offers. */
export const UserActionSchema = Schema.Literals([
  "GiveOwner",
  "Link",
  "Remove",
  "RemoveTwoFactor",
  "TakeOwner",
]);

/** An entry in the menu of a user. */
export type UserAction = typeof UserActionSchema.Type;

const NextMenu = Html.ref("NextUserMenu", "button");

/** Moves the focus to the first menu from the user at `firstNew` on, or to the last menu if there is none. */
export const focusNextUser = HtmlCommand.Focus.make({ ref: NextMenu }).pipe(
  Command.asNoop
);

/**
 * Users, each with a menu of actions. The `page` has only the first ones, and the table asks for more
 * before a person sees the end of them. The last owner who can sign in has no action that would
 * leave the installation without one, and the text below the table says why. People change their
 * own password and two-factor authentication in the profile, so their own menu has neither.
 */
export const UserTable = <M>(
  html: Html.H<M>,
  options: {
    /** Which of all users in the table the focus goes to with `focusNextUser`. */
    readonly firstNew: number | undefined;
    readonly i18n: Translator;
    readonly labelledBy: string;
    /** The focus has to go to the user at this place. */
    readonly onFocus: (place: number) => M;
    /** The table needs more users. It can come several times. */
    readonly onMore: M;
    readonly onPick: (action: UserAction, user: typeof UserRowSchema.Type) => M;
    readonly onToggle: (userId: UserId, isOpen: boolean) => M;
    /** Whose menu is open. */
    readonly openId: UserId | undefined;
    readonly ownId: UserId;
    readonly page: typeof ShownUsersSchema.Type;
  }
) => {
  const { firstNew, i18n, labelledBy, onPick, onToggle, openId, ownId, page } =
    options;

  const { count: found, lastOwner, rows } = page;
  const texts = usersTexts(i18n);
  const count = rows.length;

  const isLastOwner = (id: UserId) =>
    Option.exists(lastOwner, (owner) => owner.id === id);

  const actionsOf = ({
    id,
    owner,
    twoFactorEnabled,
  }: typeof UserRowSchema.Type) => {
    const isOwn = id === ownId;
    const link = { label: texts.text("link.action"), value: "Link" as const };

    const removeTwoFactor = {
      label: texts.text("removeTwoFactor.action"),
      value: "RemoveTwoFactor" as const,
    };

    const ownership = owner
      ? {
          label: texts.text("takeOwner.action"),
          value: "TakeOwner" as const,
        }
      : {
          label: texts.text("giveOwner.action"),
          value: "GiveOwner" as const,
        };

    const remove = {
      isDanger: true,
      label: texts.text("remove.action"),
      separated: true,
      value: "Remove" as const,
    };

    return [
      ...(isOwn ? [] : [link]),
      ...(twoFactorEnabled && !isOwn ? [removeTwoFactor] : []),
      ...(isLastOwner(id) ? [] : [ownership, remove]),
    ] satisfies readonly MenuItem<UserAction>[];
  };

  const hasMenu = (user: typeof UserRowSchema.Type) =>
    Arr.isReadonlyArrayNonEmpty(actionsOf(user));

  const next = Arr.findFirst(Arr.drop(rows, firstNew ?? count), (user) =>
    hasMenu(user)
  ).pipe(Option.orElse(() => Arr.findLast(rows, (user) => hasMenu(user))));

  const buttonOf = ({ id }: typeof UserRowSchema.Type) =>
    Option.exists(next, (user) => user.id === id)
      ? html.button.ref(NextMenu)
      : html.button;

  const menu = (user: typeof UserRowSchema.Type) => {
    const actions = actionsOf(user);

    return Arr.isReadonlyArrayNonEmpty(actions)
      ? Menu(html, {
          align: "end",
          isOpen: user.id === openId,
          items: actions,
          key: user.id,
          onPick: (action) => onPick(action, user),
          onToggle: (isOpen) => onToggle(user.id, isOpen),
          trigger: IconButton(html, {
            element: buttonOf(user),
            icon: "more",
            label: texts.text("actionsFor", { name: user.name }),
          }),
        })
      : undefined;
  };

  return html.div.class("@container kept-height").children(
    Table(html, {
      labelledBy,
      actionColumn: texts.text("actions"),
      columns: [
        texts.text("person"),
        texts.text("rights"),
        texts.text("twoFactor"),
        texts.text("since"),
      ],
      count: found,
      rows: Arr.map(rows, (user) => ({
        action: menu(user),
        cells: [
          { text: rightsOf(i18n, user) },
          { text: texts.text(user.twoFactorEnabled ? "on" : "off") },
          { text: i18n.date(user.createdAt) },
        ],
        key: user.id,
        note: user.email,
        tag: user.canSignIn ? undefined : texts.text("invited"),
        title:
          user.id === ownId
            ? texts.text("you", { name: user.name })
            : user.name,
      })),
    }),
    MoreRows(html, {
      page,
      end: texts.text("list.mostShown", { rows: i18n.number(count) }),
      more: texts.text("list.more"),
      onFocus: options.onFocus,
      onMore: options.onMore,
      rowLook: "text-[3.6875rem] @max-2xl:text-[7.6875rem]",
    }),
    Option.match(lastOwner, {
      onNone: () => false,
      onSome: ({ name }) =>
        html.p
          .class("mt-3 max-w-[68ch] text-pretty text-soft")
          .children(texts.text("onlyOwner", { name })),
    })
  );
};
