import { cn } from "cn";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as KitAlertDialog from "effect/ui/kit/AlertDialog";
import type * as KitButton from "effect/ui/kit/Button";
import * as KitDialog from "effect/ui/kit/Dialog";
import * as VirtualKeyboard from "effect/ui/kit/VirtualKeyboard";
import * as Mount from "effect/ui/Mount";
import type * as View from "effect/ui/View";

import { popupContent } from "./popup-content.ts";

const popupLook = cn(
  "flex max-h-full w-full max-w-140 scroll-pb-18 flex-col overflow-y-auto overscroll-contain rounded-xl bg-panel p-6 pb-0 text-start shadow-lg ring ring-transparent outline-none dark:ring-edge",
  "transition-pop duration-200 ease-out data-ending-style:scale-98 data-ending-style:opacity-0 data-ending-style:duration-140 data-starting-style:scale-98 data-starting-style:opacity-0",
  "max-tablet:max-w-none max-tablet:rounded-b-none max-tablet:px-4 max-tablet:pt-5 max-tablet:duration-280 max-tablet:ease-drawer max-tablet:data-ending-style:duration-200",
  "max-tablet:data-ending-style:translate-y-full max-tablet:data-ending-style:scale-100 max-tablet:data-ending-style:opacity-100 max-tablet:data-starting-style:translate-y-full max-tablet:data-starting-style:scale-100 max-tablet:data-starting-style:opacity-100",
  "motion-reduce:translate-none! motion-reduce:scale-100! motion-reduce:transition-opacity"
);

/**
 * A box over the page that needs an answer: a form, a question, or a secret that is shown once.
 * On a phone it comes from below. The caller stores `isOpen`.
 *
 * Escape and a press beside it ask to close it. With `isLocked` only the button from `close` does.
 * `isQuestion` is for a question before something is lost: a press beside it does nothing, and the
 * focus starts on the button from `close`, so an early Enter is harmless.
 *
 * `children` gets the part of the button that closes the dialog, for `Button` or `IconButton`:
 * `Button(html, { element: close }).children("Cancel")`. Put the buttons into `DialogActions`.
 * Leave `trigger` out if the button that opens the dialog is somewhere else. The focus goes back
 * to it either way. Without `trigger`, a button that opens it has to be a `Button` or an
 * `IconButton` for that in Safari.
 *
 * The content stays as it was until the dialog is out of sight. So empty a form, or forget a secret,
 * in the same step that closes the dialog. The components in it run until then too: put one that acts
 * by itself, for example one that opens a page, beside the dialog.
 */
export const Dialog = <
  M,
  C extends View.Children<M>,
  T extends View.Content<M> = never,
>(
  html: Html.H<M>,
  options: {
    readonly children: (close: KitButton.ButtonElement<M>) => C;
    readonly description?: string | undefined;
    readonly isLocked?: boolean | undefined;
    readonly isOpen: boolean;
    readonly isQuestion?: boolean | undefined;
    readonly key?: string | undefined;
    /** Runs when the closed dialog is gone from the screen. */
    readonly onClosed?: M | undefined;
    readonly onToggle: (isOpen: boolean) => M;
    readonly title: string;
    readonly trigger?: ((open: KitButton.ButtonElement<M>) => T) | undefined;
  }
) => {
  const draw =
    options.isQuestion === true ? KitAlertDialog.AlertDialog : KitDialog.Dialog;

  return draw(html, {
    key: options.key,
    onEmit: {
      RequestedClose: ({ reason }) =>
        options.isLocked === true && reason !== "close-press"
          ? undefined
          : options.onToggle(false),
      RequestedOpen: () => options.onToggle(true),
      Settled: ({ open }) => (open ? undefined : options.onClosed),
    },
    props: { open: options.isOpen },
    view: (dialog) => {
      const close = dialog.close(html.button);

      const content = popupContent(html, dialog, () => [
        dialog
          .title(html.h2)
          .class("text-lg font-bold text-balance")
          .children(options.title),
        options.description !== undefined &&
          dialog
            .description(html.p)
            .class("mt-2 text-pretty text-soft")
            .children(options.description),
        ...options.children(
          options.isQuestion === true ? dialog.initialFocus(close) : close
        ),
      ]);

      return html.div.class("contents").children(
        options.trigger?.(dialog.trigger(html.button)),
        dialog.portal(html.div)?.children(
          dialog
            .backdrop(html.div)
            ?.class(
              "fixed inset-0 bg-scrim transition-opacity duration-200 data-ending-style:opacity-0 data-ending-style:duration-140 data-starting-style:opacity-0"
            ),
          dialog
            .viewport(html.div)
            .onMount(
              VirtualKeyboard.TrackKeyboard().pipe(
                Mount.map(() => Component.noop)
              )
            )
            .class(
              "fixed inset-0 bottom-(--keyboard-inset,0px) grid grid-rows-[minmax(0,1fr)] place-items-center p-6 max-tablet:items-end max-tablet:p-0 max-tablet:pt-12"
            )
            .children(
              dialog
                .popup(html.div)
                .class(popupLook)
                .children(...content)
            )
        )
      );
    },
  });
};

/** The row of buttons at the end of a dialog. It stays in view while the content scrolls. */
export const DialogActions = <M>(html: Html.H<M>) =>
  html.div.class(
    "sticky bottom-0 -mx-6 mt-3 flex flex-none justify-end gap-2 bg-panel px-6 pt-3 pb-6 max-tablet:-mx-4 max-tablet:px-4 max-tablet:pb-safe-5 max-tablet:*:flex-1"
  );
