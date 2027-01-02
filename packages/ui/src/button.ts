import { cn } from "cn";
import type * as Html from "effect/ui/html/Html";
import * as KitButton from "effect/ui/kit/Button";

import { Icon } from "./icon.ts";
import type { IconName } from "./icon.ts";

const press =
  "transition-press duration-140 ease-out select-none active:not-aria-disabled:not-focus-visible:scale-97 motion-reduce:transition-none motion-reduce:active:scale-100!";

const variants = {
  framed: "border-edge bg-panel not-aria-disabled:hover:bg-sunk",
  primary:
    "border-transparent bg-primary text-on-primary not-aria-disabled:hover:bg-primary-hover",
  quiet: "border-transparent not-aria-disabled:hover:bg-press",
};

export interface Look {
  /** Marks a button that takes something away for good. */
  readonly isDanger?: boolean | undefined;
  readonly size?: "large" | "normal" | undefined;
  readonly variant?: keyof typeof variants | undefined;
}

const iconLook = cn(
  "inline-grid size-8 flex-none place-items-center rounded-md text-soft hover:bg-press pointer-coarse:size-11",
  press
);

/** The classes of a button, for a control that draws its own button element. */
export const buttonLook = ({
  isDanger,
  size = "normal",
  variant = "framed",
}: Look) =>
  cn(
    "inline-flex min-h-8 max-w-full shrink-0 items-center justify-center gap-1.5 rounded-md border px-3 font-semibold wrap-anywhere no-underline pointer-coarse:min-h-11",
    size === "large" && "min-h-11.5 px-3.5 text-md",
    "aria-disabled:opacity-75",
    press,
    variants[variant],
    isDanger === true && "text-danger"
  );

const clickable = <M, R = never>(button: KitButton.ButtonElement<M, R>) =>
  button.forward((node) =>
    node.elementAttrs["tabindex"] === undefined
      ? node.attr("tabindex", "0")
      : node
  );

/**
 * A button with a text. Chain the text and the attributes: `Button(html, { onPress }).children("Save")`.
 *
 * A `busy` button ignores presses and keeps the focus, for a request that is running. So does one
 * with `isDisabled`, for something that is not possible now. Say why beside it. Pass `element` to put
 * the button on the trigger or the close button of a popup.
 *
 * It has a `tabindex`, because Safari gives a clicked button the focus only with one. So a dialog
 * can give the focus back to the button that opened it. A `tabindex` of your own stays.
 */
export const Button = <M, R = never>(
  html: Html.H<M>,
  options: Look & {
    readonly busy?: boolean | undefined;
    readonly element?: KitButton.ButtonElement<M, R> | undefined;
    readonly isDisabled?: boolean | undefined;
    readonly onPress?: M | undefined;
    readonly type?: "button" | "submit" | undefined;
  }
) =>
  KitButton.Button(html, {
    element: clickable<M, R>(options.element ?? html.button),
    onPress: options.onPress,
    props: {
      disabled: options.busy === true || options.isDisabled === true,
      focusableWhenDisabled: true,
      type: options.type,
    },
  }).class(buttonLook(options));

/** A link that looks like a button: `LinkButton(html, { href }).children("Open")`. */
export const LinkButton = <M>(
  html: Html.H<M>,
  options: Look & { readonly href: string }
) => html.a.attr("href", options.href).class(buttonLook(options));

/**
 * A button that shows only an icon. `label` is its name for screen readers and its tooltip.
 *
 * Pass `element` to put it on the trigger or the close button of a popup.
 */
export const IconButton = <M, R = never>(
  html: Html.H<M>,
  options: {
    readonly element?: KitButton.ButtonElement<M, R> | undefined;
    readonly icon: IconName;
    readonly label: string;
    readonly onPress?: M | undefined;
  }
) =>
  KitButton.Button(html, {
    element: clickable<M, R>(options.element ?? html.button),
    onPress: options.onPress,
  })
    .class(iconLook)
    .attrs({ "aria-label": options.label, title: options.label })
    .children(Icon(html, options.icon));

/**
 * The button that switches between the light and the dark view. It shows the view that a press
 * leads to, also while `data-theme` is unset and the system decides.
 */
export const ThemeButton = <M>(
  html: Html.H<M>,
  options: {
    readonly dark: string;
    readonly light: string;
    readonly onPress: M;
  }
) =>
  KitButton.Button(html, {
    element: clickable(html.button),
    onPress: options.onPress,
  })
    .class(iconLook)
    .children(
      html.span
        .class("dark:hidden")
        .children(
          Icon(html, "moon"),
          html.span.class("sr-only").children(options.dark)
        ),
      html.span
        .class("hidden dark:inline")
        .children(
          Icon(html, "sun"),
          html.span.class("sr-only").children(options.light)
        )
    );
