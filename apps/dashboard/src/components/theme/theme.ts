import { SaveCookie } from "@louver/i18n/save-cookie";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as UiSchema from "effect/ui/UiSchema";

/** The view that a user chose. `system` follows the setting of the device. */
export const ThemeSchema = Schema.Literals(["dark", "light", "system"]);

export const themeCookie = "theme";

export const ThemeMessage = UiSchema.TaggedEnum({
  ChangedSystemTheme: { isDark: Schema.Boolean },
  ChoseTheme: { theme: ThemeSchema },
  PressedOtherTheme: {},
});

/** Keeps the chosen view for all pages. `ChoseTheme` sets it, and `PressedOtherTheme` switches between light and dark. */
export const Theme = Component.define({
  message: ThemeMessage,
  model: Schema.Struct({
    isSystemDark: Schema.Boolean,
    theme: ThemeSchema,
  }),
  name: "Theme",
  props: Schema.Struct({ theme: ThemeSchema }),
  restore: false,
  shares: {
    receives: ["ChoseTheme", "PressedOtherTheme"],
    value: ({ model }) => model.theme,
  },
}).make({
  init: ({ props }) => ({ isSystemDark: false, theme: props.theme }),
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(prefers-color-scheme: dark)", (isDark) =>
      ThemeMessage.ChangedSystemTheme({ isDark })
    ),
  ],
  update: {
    ChangedSystemTheme: (state, { isDark }) =>
      state.evolve({ isSystemDark: isDark }),

    ChoseTheme: (state, { theme }) =>
      state
        .evolve({ theme })
        .run(SaveCookie.make({ name: themeCookie, value: theme })),

    PressedOtherTheme: (state) => {
      const { isSystemDark, theme } = state.model;
      const isDark = theme === "system" ? isSystemDark : theme === "dark";
      const other = isDark ? "light" : "dark";
      const next = isDark === isSystemDark ? other : "system";

      return state
        .evolve({ theme: next })
        .run(SaveCookie.make({ name: themeCookie, value: next }));
    },
  },
});

/** The tags in the head of a page that make it light or dark from the start. */
export const themeHead = (theme: typeof ThemeSchema.Type) => [
  HtmlHead.meta({
    content: theme === "system" ? "light dark" : theme,
    name: "color-scheme",
  }),
  ...(theme === "system" ? [] : [HtmlHead.htmlData("data-theme", theme)]),
];
