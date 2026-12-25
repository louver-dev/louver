import type { UserSchema } from "@louver/contracts/user/user";
import { Avatar } from "@louver/ui/avatar";
import { Icon } from "@louver/ui/icon";
import { Menu } from "@louver/ui/menu";
import * as Html from "effect/ui/html/Html";

import { ThemeSwitch } from "../components/theme/theme-switch.ts";
import { AppRoute } from "../routes.ts";
import type { Translator } from "../texts/i18n.ts";

/** The button that opens the menu of the account. */
export const AccountButton = Html.ref("AccountButton", "button");

/** The signed-in user with a menu for the account, and the button for the light or dark view. */
export const Account = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    /** The navigation can hold this menu twice. Only the one in sight can get the focus. */
    readonly isInSight: boolean;
    readonly isOpen: boolean;
    /** Draws only the picture of the user on a narrow window. */
    readonly isRail: boolean;
    readonly onSignOut: M;
    readonly onToggle: (isOpen: boolean) => M;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { i18n, isInSight, isOpen, isRail, onSignOut, onToggle, user } =
    options;

  return html.div
    .class(
      "flex items-center gap-1 border-t border-line px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]",
      isRail && "max-wide:flex-col-reverse max-wide:gap-0.5"
    )
    .children(
      Menu(html, {
        heading: [
          html.p
            .class("px-2.5 pt-1 pb-1.5 text-sm wrap-anywhere text-soft")
            .children(user.email),
        ],
        items: [
          {
            href: AppRoute.Profile.href(),
            icon: "person",
            label: i18n.text("account.profile"),
            value: "profile",
          },
          {
            icon: "sign-out",
            label: i18n.text("account.signOut"),
            separated: true,
            value: "sign-out",
          },
        ],
        onPick: (value) => (value === "sign-out" ? onSignOut : undefined),
        side: "top",
        trigger: (isInSight ? html.button.ref(AccountButton) : html.button)
          .class(
            "flex min-h-10 min-w-0 grow items-center gap-2 rounded-md px-2 text-start font-medium hover:bg-press aria-expanded:bg-press pointer-coarse:min-h-11",
            isRail && "max-wide:w-full max-wide:justify-center max-wide:px-0"
          )
          .children(
            Avatar(html, user.name),
            html.span
              .class("truncate", isRail && "max-wide:sr-only")
              .children(user.name),
            html.span
              .class("ms-auto text-soft", isRail && "max-wide:hidden")
              .children(Icon(html, "up"))
          ),
        isOpen,
        onToggle,
      }),
      ThemeSwitch(html, {})
    );
};
