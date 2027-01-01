import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Html from "effect/ui/html/Html";
import * as KitToast from "effect/ui/kit/Toast";
import * as Subscription from "effect/ui/Subscription";
import type * as View from "effect/ui/View";

import { IconButton } from "#ui/button.ts";

const RequestSchema = Schema.Union([
  Schema.TaggedStruct("RequestedAdd", { toast: KitToast.ToastData }),
  Schema.TaggedStruct("RequestedClose", { id: Schema.String }),
]);

const [AddSchema, CloseSchema] = RequestSchema.members;

const Post = Html.component({
  message: KitToast.ToastProvider.receives,
  model: Schema.Struct({}),
  name: "PostMessage",
  props: Schema.Struct({ id: Schema.String, isOpen: Schema.Boolean }),
  restore: false,
}).make({
  init: () => ({}),
  subscriptions: ({ props: { id, isOpen } }) => [
    Subscription.make("Post", `${isOpen} ${id}`, () =>
      Stream.succeed(
        isOpen
          ? AddSchema.make({ toast: { id, dismissible: false, title: id } })
          : CloseSchema.make({ id })
      )
    ),
  ],
  update: (state, request) => state.send(KitToast.ToastProvider, request),
  view: (html) => html.span.class("hidden"),
});

/**
 * Messages in a corner of the window, the newest one first. They stay until the person closes them, also in
 * front of an open dialog, which stays open when the person presses something in a message. F6 leads to them
 * and back. They do not cover an element with the anchor name `--sidebar`, and they wait while a
 * `Drawer` or a `Menu` is open.
 *
 * The caller keeps the `messages`. Set `isOpen` of the one with this `id` to `false` on `onClose`, and do not
 * remove it, so that the focus can go back to where it was. Screen readers read a message when it appears,
 * so draw this part also while there are none.
 */
export const Messages = <M, C extends View.Content<M>>(
  html: Html.H<M>,
  options: {
    readonly close: string;
    /** The name of the region for screen readers. */
    readonly label: string;
    readonly messages: readonly {
      readonly details?: C | undefined;
      readonly id: string;
      readonly isOpen: boolean;
      readonly text: string;
    }[];
    readonly onClose: (id: string) => M;
  }
) =>
  KitToast.ToastProvider(html, {
    onEmit: { Dismissed: ({ id }) => options.onClose(id) },
    props: { limit: 100, timeout: 0 },
    view: (provider) =>
      html.div.class("contents").children(
        Arr.map(options.messages, ({ id, isOpen }) =>
          Post(html, { key: id, props: { id, isOpen } })
        ),
        provider
          .viewport(html.div)
          .attr("aria-label", options.label)
          .class(
            "pointer-events-none inset-auto start-1 top-0 bottom-1 m-0 flex h-auto max-w-108 flex-col justify-end-safe gap-2 overflow-y-auto overscroll-contain border-0 bg-transparent p-4 text-ink outline-none supports-[anchor-name:--a]:start-[calc(anchor(--sidebar_right,0px)+0.25rem)] supports-[anchor-name:--a]:bottom-[calc(anchor(--connection-notice_top,0.25rem)-0.5rem)]",
            "max-tablet:start-0! max-tablet:end-0 max-tablet:top-13 max-tablet:bottom-0! max-tablet:max-w-none max-tablet:justify-start",
            "[:root:has([data-drawer],[role=menu])_&]:invisible"
          )
          .children(
            Arr.map(provider.toasts, (toast) =>
              provider
                .root({ element: html.div, toast })
                .attr(
                  "aria-hidden",
                  toast.transitionStatus === "ending" ? "true" : undefined
                )
                .class(
                  "pointer-events-auto flex flex-none items-start gap-3 rounded-lg border border-edge bg-panel py-3 ps-4 pe-2 shadow-lg"
                )
                .children(
                  Arr.findFirst(
                    options.messages,
                    ({ id }) => id === toast.id
                  ).pipe(
                    Option.map(({ details, text }) => [
                      html.div
                        .class("min-w-0 flex-1 py-1")
                        .children(
                          provider
                            .title({ element: html.p, toast })
                            .class("text-pretty wrap-anywhere")
                            .children(text),
                          details
                        ),
                      IconButton(html, {
                        element: provider.close({
                          element: html.button,
                          toast,
                        }),
                        icon: "close",
                        label: options.close,
                      }),
                    ]),
                    Option.getOrElse(() => [])
                  )
                )
            )
          )
      ),
  });
