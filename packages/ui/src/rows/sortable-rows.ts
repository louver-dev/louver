import type * as Html from "effect/ui/html/Html";
import * as SortableList from "effect/ui/kit/SortableList";
import type * as View from "effect/ui/View";

import { Icon } from "#ui/icon.ts";

const events = {
  Cancelled: "cancelled",
  Dropped: "dropped",
  Moved: "moved",
  PickedUp: "pickedUp",
} as const;

/** What happened to the row `id` last. Places start at 1. */
export interface SortableNews {
  readonly count: number;
  readonly event: (typeof events)[keyof typeof events];
  readonly id: string;
  readonly place: number;
}

/**
 * An ordered list whose rows a person can move, with the pointer or with the keyboard. `rows` draws
 * them: put `item(id)` around each row and `handle(id, "3")` into it, with the place of the row.
 *
 * `announce` says in words what happened. Say with `pickedUp` that the arrow keys move the row.
 */
export const SortableRows = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly announce: (news: SortableNews) => string;
    readonly handleLabel: (id: string) => string;
    readonly items: readonly string[];
    readonly key: string;
    readonly onMove: (move: {
      readonly from: number;
      readonly to: number;
    }) => M;
    readonly rows: (parts: {
      readonly handle: (id: string, place: string) => View.Content<M>;
      readonly item: (
        id: string
      ) => Html.Element<M, never, Html.EventsOf<"li">, HTMLLIElement, "li">;
    }) => C;
  }
) =>
  SortableList.SortableList(html, {
    key: options.key,
    onEmit: ({ from, to }) => options.onMove({ from, to }),
    props: { items: options.items },
    view: ({ announcement, handle, item, list, status }) =>
      html.div.children(
        list(html.ol).children(
          options.rows({
            handle: (id, place) =>
              handle({ element: html.button, id })
                .attrs({
                  "aria-label": options.handleLabel(id),
                  title: options.handleLabel(id),
                })
                .class(
                  "inline-flex h-8 cursor-grab items-center gap-0.5 rounded-sm px-1 text-soft tabular-nums hover:bg-press hover:text-ink data-moving:cursor-grabbing data-moving:bg-press data-moving:text-ink pointer-coarse:h-11"
                )
                .children(Icon(html, "grip"), place),
            item: (id) =>
              item({ element: html.li, id }).class(
                "relative bg-panel data-dragging:z-1 data-dragging:translate-y-(--sortable-drag-y) data-dragging:shadow-lg data-moving:not-data-dragging:bg-sunk",
                "data-drop-position:before:pointer-events-none data-drop-position:before:absolute data-drop-position:before:inset-x-0 data-drop-position:before:z-2 data-drop-position:before:h-0.5 data-drop-position:before:bg-ink data-[drop-position=after]:before:-bottom-px data-[drop-position=before]:before:-top-px"
              ),
          })
        ),
        status(html.p)
          .class("sr-only")
          .children(
            announcement === undefined
              ? ""
              : options.announce({
                  count: announcement.count,
                  event: events[announcement._tag],
                  id: announcement.id,
                  place: announcement.position,
                })
          )
      ),
  });
