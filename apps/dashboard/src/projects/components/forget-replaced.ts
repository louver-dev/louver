import { EntityKeySchema } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { inBrowser } from "#dashboard/components/page-state/in-browser.ts";
import {
  FindReplaced,
  KeyedRowsSchema,
} from "#dashboard/projects/queries/find-replaced.ts";
import { ForgetItems } from "#dashboard/projects/queries/forget-items.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedRows: {},
  FoundReplaced: { keys: Schema.Array(EntityKeySchema) },
});

/**
 * Draws nothing. When a key in the `rows` of a list belongs to something newer than the last time
 * that the tab asked for it, the page of the key asks the server first. So it does not show the one
 * from before, also when the server does not answer. Rows that are older than that change nothing.
 */
export const ForgetReplaced = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "ForgetReplaced",
  props: KeyedRowsSchema,
  restore: false,
})
  .make({
    init: () => ({}),
    onPropsChange: ({ rows }, previous) =>
      rows === previous.rows ? undefined : Message.ArrivedRows(),
    subscriptions: () => [inBrowser(Message.ArrivedRows())],
    update: {
      ArrivedRows: (state) =>
        state.run(
          FindReplaced.make(state.props).pipe(
            Command.map((keys) => Message.FoundReplaced({ keys }))
          )
        ),
      FoundReplaced: (state, { keys }) => {
        const { kind, projectId } = state.props;

        return Arr.isReadonlyArrayNonEmpty(keys)
          ? state.run(ForgetItems.make({ keys, kind, projectId }))
          : state.model;
      },
    },
    view: (html) => html.span.class("hidden"),
  })
  .pipe(Component.provide([FindReplaced.layer, ForgetItems.layer]));
