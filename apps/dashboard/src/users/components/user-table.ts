import type { UserRowSchema } from "@louver/contracts/list/users/answer";
import type { UserId } from "@louver/contracts/user/user";
import { IconButton } from "@louver/ui/button";
import { Menu } from "@louver/ui/menu";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { PagedRows } from "#dashboard/projects/components/paged-rows.ts";
import type { ShownUsersSchema } from "#dashboard/projects/queries/project/list-users.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { rightsOf } from "./rights.ts";

/** What the menu of a user offers. */
export const UserActionSchema = Schema.Literals([
  "Download",
  "GiveOwner",
  "Link",
  "Remove",
  "RemoveTwoFactor",
  "TakeOwner",
]);

/** An entry in the menu of a user. */
export type UserAction = typeof UserActionSchema.Type;

const labels = {
  Download: "download.action",
  GiveOwner: "giveOwner.action",
  Link: "link.action",
  Remove: "remove.action",
  RemoveTwoFactor: "removeTwoFactor.action",
  TakeOwner: "takeOwner.action",
} as const;

/** What the table shows: the `page`, and who the signed-in owner in it is. */
export interface ShownUsers {
  readonly ownId: UserId;
  readonly page: typeof ShownUsersSchema.Type;
}

const actionsOf = (
  { ownId, page }: ShownUsers,
  { id, owner, twoFactorEnabled }: typeof UserRowSchema.Type
) => {
  const isOwn = id === ownId;
  const isLastOwner = Option.exists(page.lastOwner, (last) => last.id === id);

  return [
    ...(isOwn ? [] : ["Link" as const, "Download" as const]),
    ...(twoFactorEnabled && !isOwn ? ["RemoveTwoFactor" as const] : []),
    ...(isLastOwner
      ? []
      : [
          owner ? ("TakeOwner" as const) : ("GiveOwner" as const),
          "Remove" as const,
        ]),
  ] satisfies readonly UserAction[];
};

const hasActions = (users: ShownUsers, user: typeof UserRowSchema.Type) =>
  Arr.isReadonlyArrayNonEmpty(actionsOf(users, user));

/** Whether the table has a menu for this user. Users who are not on the `page` have none, and users without an action have none either. */
export const hasMenu = (users: ShownUsers, userId: UserId) =>
  Arr.some(
    users.page.rows,
    (user) => user.id === userId && hasActions(users, user)
  );

const NextMenu = Html.ref("NextUserMenu", "button");

/** Moves the focus to the first menu from the user at `firstNew` on, or to the last menu if there is none. */
export const focusNextUser = HtmlCommand.Focus.make({ ref: NextMenu }).pipe(
  Command.asNoop
);

/**
 * Users, each with a menu of actions. The `page` has only the first ones, and the table asks for more
 * before a person sees the end of them. The last owner who can sign in has no action that would
 * leave the installation without one, and the text below the table says why. People change their
 * own password and two-factor authentication in the profile, and download their data there, so their
 * own menu has none of these.
 */
export const UserTable = <M>(
  html: Html.H<M>,
  options: ShownUsers & {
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
  }
) => {
  const { firstNew, i18n, labelledBy, onPick, onToggle, openId, ownId, page } =
    options;

  const { lastOwner, rows } = page;
  const texts = usersTexts(i18n);
  const count = rows.length;

  const next = Arr.findFirst(Arr.drop(rows, firstNew ?? count), (user) =>
    hasActions(options, user)
  ).pipe(
    Option.orElse(() => Arr.findLast(rows, (user) => hasActions(options, user)))
  );

  const buttonOf = ({ id }: typeof UserRowSchema.Type) =>
    Option.exists(next, (user) => user.id === id)
      ? html.button.ref(NextMenu)
      : html.button;

  const menu = (user: typeof UserRowSchema.Type) => {
    const items = Arr.map(actionsOf(options, user), (action) => ({
      isDanger: action === "Remove",
      label: texts.text(labels[action]),
      separated: action === "Remove",
      value: action,
    }));

    return Arr.isReadonlyArrayNonEmpty(items)
      ? Menu(html, {
          items,
          align: "end",
          isOpen: user.id === openId,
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
    ...PagedRows(html, {
      labelledBy,
      page,
      actionColumn: texts.text("actions"),
      columns: [
        texts.text("person"),
        texts.text("rights"),
        texts.text("twoFactor"),
        texts.text("since"),
      ],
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
