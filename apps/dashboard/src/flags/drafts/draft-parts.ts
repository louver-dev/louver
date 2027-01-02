import { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Num from "effect/Number";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";
import type * as View from "effect/ui/View";

import { guardedSection } from "#dashboard/components/page-state/guarded-section.ts";
import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { DraftStep } from "#dashboard/flag-config/drafts/draft-step.ts";
import {
  Drafts,
  DraftsMessage,
  entryAt,
} from "#dashboard/flag-config/drafts/drafts.ts";
import { ItemRoute, editorRoute } from "#dashboard/flag-config/page-address.ts";
import {
  EditorPropsSchema,
  OpenRows,
} from "#dashboard/flags/editor/editor-message.ts";
import type { historyOf } from "#dashboard/flags/history/flag-history.ts";
import { RightsSchema } from "#dashboard/projects/can-edit.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { DraftDock } from "./draft-dock.ts";
import { RightsNote } from "./rights-note.ts";

const Message = UiSchema.TaggedEnum({
  ChangedOpenRows: { open: Schema.Array(Schema.String) },
  ChangedPart: {},
  EditedConfig: { edit: ConfigEdit },
  PressedComplete: { row: Schema.String },
  PressedRetry: {},
});

/** What an editor needs to show a draft and to change it. */
export interface EditorPartOptions<M> extends Readonly<
  typeof EditorPropsSchema.Type
> {
  readonly canEdit: boolean;
  readonly i18n: Translator;
  readonly onEdit: (edit: typeof ConfigEdit.Type) => M;
  /** The names of the rows whose fields are open now. */
  readonly onOpen: (open: readonly string[]) => M;
}

/**
 * Makes the component with the parts of a flag or a segment in an environment, and with the draft of
 * the person below them. The address says which part it shows: the `editor`, the `history`, or what is
 * in the slot `other`. The slot `aside` stands beside all of them, and `review` belongs to `DraftDock`.
 */
export const draftParts = <Extra, ExtraText, R>(options: {
  /** What an editor reads in an environment that only admins can change. */
  readonly adminsOnly: <M>(
    html: Html.H<M>,
    i18n: Translator,
    environmentName: string
  ) => View.Input<M>;
  readonly editor: <M>(
    html: Html.H<M>,
    options: EditorPartOptions<M>,
    extra: Extra
  ) => View.Content<M, R>;
  /** What only this `editor` needs. */
  readonly extra: Schema.Codec<Extra, ExtraText>;
  readonly history: ReturnType<typeof historyOf>;
  /** The classes around the part and the `aside`. */
  readonly look: string;
  readonly name: string;
  /** What stands in the history until somebody saves a version. */
  readonly noVersion: <M>(
    html: Html.H<M>,
    i18n: Translator,
    environmentName: string
  ) => View.Input<M>;
}) =>
  Html.component({
    message: Message,
    model: Schema.Struct({
      attempt: Schema.Natural,
      ...OpenRows.Schema.fields,
    }),
    name: options.name,
    props: Schema.Struct({
      ...Struct.omit(EditorPropsSchema.fields, ["asked", "draft", "open"]),
      environment: EnvironmentSchema,
      extra: options.extra,
      rights: RightsSchema,
      route: ItemRoute,
    }),
    reads: { drafts: Drafts, i18n: Texts },
    slots: ["aside", "other", "review"],
  }).make({
    init: () => ({ attempt: 0, ...OpenRows.none }),
    update: {
      ChangedOpenRows: (state, { open }) => state.evolve({ open }),
      ChangedPart: (state) =>
        state.props.route.search.view === undefined
          ? state.model
          : state.evolve(OpenRows.answered),
      EditedConfig: (state, { edit }) => {
        const { current, flag, place } = state.props;

        return state.send(
          Drafts,
          DraftsMessage.SteppedDraft({
            current,
            place,
            flagKey: flag.key,
            step: DraftStep.Edited({ edit, flag }),
          })
        );
      },
      PressedComplete: (state, { row }) => {
        const { route } = state.props;
        const next = state.evolve(OpenRows.ask(state.model, row));

        return route.search.view === undefined
          ? next
          : next.run(
              Router.push(AppRoute, editorRoute(route)).pipe(Command.asNoop)
            );
      },
      PressedRetry: (state) => state.evolve({ attempt: Num.increment }),
    },
    view: (html, { attempt, ...rows }) => {
      const { environment, extra, rights, route, ...editor } = html.props;
      const { current, flag, place, segments } = editor;
      const { drafts, i18n } = html.reads;
      const { revision, view = "editor" } = route.search;
      const entry = entryAt(drafts, place);
      const canEdit = rights === "edit";

      const showPart = () => {
        if (view === "history" && current.revision === 0) {
          return html.p
            .class("text-soft")
            .children(options.noVersion(html, i18n, environment.name));
        }

        if (view === "history") {
          return guardedSection(
            html,
            options.history(html, {
              key: `${revision}`,
              onEmit: {
                RequestedRestore: ({ config }) =>
                  Message.EditedConfig({
                    edit: ConfigEdit.Replaced({ config }),
                  }),
              },
              props: { canEdit, current, environment, flag, place, route },
            }),
            { attempt, onRetry: Message.PressedRetry() }
          );
        }

        return view === "editor"
          ? options.editor(
              html,
              {
                ...editor,
                ...rows,
                canEdit,
                i18n,
                draft: entry.draft,
                onEdit: (edit) => Message.EditedConfig({ edit }),
                onOpen: (open) => Message.ChangedOpenRows({ open }),
              },
              extra
            )
          : html.slots.other;
      };

      return html.div.children(
        WhenChanged(html, {
          onEmit: { ChangedValue: () => Message.ChangedPart() },
          props: { value: view },
        }),
        html.div.class(options.look).children(
          html.div.children(
            RightsNote(html, {
              adminsOnly: options.adminsOnly(html, i18n, environment.name),
              i18n,
              rights,
            }),
            showPart()
          ),
          html.slots.aside
        ),
        DraftDock(html, {
          onEmit: {
            PressedComplete: ({ row }) => Message.PressedComplete({ row }),
          },
          props: { current, entry, environment, flag, place, segments },
          slots: { review: html.slots.review },
        })
      );
    },
  });
