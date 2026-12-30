import type { ListedUserSchema } from "@louver/contracts/user/listed-user";
import type { UserId } from "@louver/contracts/user/user";
import { IconButton } from "@louver/ui/button";
import { Menu } from "@louver/ui/menu";
import type { MenuItem } from "@louver/ui/menu";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** What the menu of a user offers. */
export type UserAction =
  | "GiveOwner"
  | "Link"
  | "Remove"
  | "RemoveTwoFactor"
  | "TakeOwner";

/**
 * All users, each with a menu of actions. The last owner who can sign in has no action that would
 * leave the installation without one, and the text below the table says why. People change their
 * own password and two-factor authentication in the profile, so their own menu has neither.
 */
export const UserTable = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly items: readonly (typeof ListedUserSchema.Type)[];
    readonly labelledBy: string;
    readonly onPick: (
      action: UserAction,
      user: typeof ListedUserSchema.Type
    ) => M | undefined;
    readonly onToggle: (userId: UserId, isOpen: boolean) => M;
    /** Whose menu is open. */
    readonly openId: UserId | undefined;
    readonly ownId: UserId;
    readonly rightsOf: (user: typeof ListedUserSchema.Type) => string;
  }
) => {
  const { i18n, items, labelledBy, onPick, onToggle, openId, ownId } = options;
  const texts = usersTexts(i18n);

  const owners = Arr.filter(
    items,
    ({ canSignIn, owner }) => canSignIn && owner
  );

  const lastOwner = owners.length === 1 ? owners[0] : undefined;

  const actionsOf = ({
    id,
    owner,
    twoFactorEnabled,
  }: typeof ListedUserSchema.Type) => {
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
      ...(twoFactorEnabled === true && !isOwn ? [removeTwoFactor] : []),
      ...(id === lastOwner?.id ? [] : [ownership, remove]),
    ] satisfies readonly MenuItem<UserAction>[];
  };

  const menu = (user: typeof ListedUserSchema.Type) => {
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
            icon: "more",
            label: texts.text("actionsFor", { name: user.name }),
          }),
        })
      : undefined;
  };

  return html.div.children(
    Table(html, {
      labelledBy,
      actionColumn: texts.text("actions"),
      columns: [
        texts.text("person"),
        texts.text("rights"),
        texts.text("twoFactor"),
        texts.text("since"),
      ],
      rows: Arr.map(items, (user) => ({
        action: menu(user),
        cells: [
          { text: options.rightsOf(user) },
          { text: texts.text(user.twoFactorEnabled === true ? "on" : "off") },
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
    lastOwner !== undefined &&
      html.p
        .class("mt-3 max-w-[68ch] text-pretty text-soft")
        .children(texts.text("onlyOwner", { name: lastOwner.name }))
  );
};
