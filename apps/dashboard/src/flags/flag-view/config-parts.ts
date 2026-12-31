import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedSection } from "#dashboard/components/page-state/guarded-section.ts";
import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { DraftStep } from "#dashboard/flag-config/drafts/draft-step.ts";
import {
  Drafts,
  DraftsMessage,
  entryAt,
} from "#dashboard/flag-config/drafts/drafts.ts";
import { DraftDock } from "#dashboard/flags/drafts/draft-dock.ts";
import {
  EditorPropsSchema,
  OpenRows,
} from "#dashboard/flags/editor/editor-message.ts";
import { FlagHistory } from "#dashboard/flags/history/flag-history.ts";
import { RightsSchema } from "#dashboard/projects/can-edit.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { partOf, rulesRoute } from "./flag-part.ts";
import { RightsNote } from "./rights-note.ts";
import { RulesPart } from "./rules-part.ts";
import { VariantsTable } from "./variants-table.ts";

const Message = UiSchema.TaggedEnum({
  ChangedOpenRows: { open: Schema.Array(Schema.String) },
  ChangedPart: {},
  EditedConfig: { edit: ConfigEdit },
  PressedComplete: { row: Schema.String },
  PressedRetry: {},
});

/** A flag in an environment, with everything that is loaded for it. */
export const ConfigPropsSchema = Schema.Struct({
  current: CurrentConfigSchema,
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  flag: FlagOverviewSchema,
  people: Schema.Array(OtherUserSchema),
  place: FlagConfigRefSchema,
  rights: RightsSchema,
  route: AppRoute.subset(["Flag"]),
  /** The keys in its rules that belong to no segment any more. */
  goneSegments: Schema.Array(Schema.String),
  /** Whether the project has segments, or nobody knows yet. */
  hasSegments: Schema.Boolean,
  segments: EditorPropsSchema.fields.segments,
  /** Whether a segment of the saved rules is missing in `segments` because it did not load. */
  segmentsFailed: Schema.Boolean,
});

/** The rules, the variants or the history of a flag in an environment, with the draft of the person. The `aside` stands beside them, or below where there is little room. */
export const ConfigParts = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    ...OpenRows.Schema.fields,
  }),
  name: "ConfigParts",
  props: Schema.Struct({
    ...ConfigPropsSchema.fields,
    /** The row that decided about the answer for a person, to light it up. */
    decidingRow: Schema.Option(Schema.String),
    /** What the saved flag and its segments depend on, to suggest it. */
    used: EditorPropsSchema.fields.used,
  }),
  reads: { drafts: Drafts, i18n: Texts },
  slots: ["aside"],
}).make({
  init: () => ({ attempt: 0, ...OpenRows.none }),
  update: {
    ChangedOpenRows: (state, { open }) => state.evolve({ open }),
    ChangedPart: (state) =>
      partOf(state.props.route.search) === "rules"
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
      const { search } = state.props.route;

      const next = state.evolve(OpenRows.ask(state.model, row));

      return partOf(search) === "rules"
        ? next
        : next.run(
            Router.push(AppRoute, rulesRoute(state.props.route)).pipe(
              Command.asNoop
            )
          );
    },
    PressedRetry: (state) => state.evolve({ attempt: state.model.attempt + 1 }),
  },
  view: (html, { asked, attempt, open }) => {
    const { current, environment, flag, people, place, rights, route } =
      html.props;

    const { decidingRow, environments, goneSegments, hasSegments } = html.props;
    const { segments, used } = html.props;

    const { drafts, i18n } = html.reads;
    const entry = entryAt(drafts, place);
    const canEdit = rights === "edit";
    const part = partOf(route.search);

    const parts = {
      history: () =>
        guardedSection(
          html,
          FlagHistory(html, {
            key: `${route.search.revision}`,
            onEmit: {
              RequestedRestore: ({ config }) =>
                Message.EditedConfig({ edit: ConfigEdit.Replaced({ config }) }),
            },
            props: {
              canEdit,
              current,
              environment,
              flag,
              people,
              place,
              route,
            },
          }),
          { attempt, onRetry: Message.PressedRetry() }
        ),
      rules: () =>
        RulesPart(html, {
          asked,
          canEdit,
          current,
          decidingRow,
          flag,
          i18n,
          open,
          segments,
          used,
          draft: entry.draft,
          environments: Arr.filter(
            environments,
            ({ id }) => id !== environment.id
          ),
          onEdit: (edit) => Message.EditedConfig({ edit }),
          onOpen: (rows) => Message.ChangedOpenRows({ open: rows }),
          scope: {
            goneSegments,
            hasSegments,
            env: environment.key,
            environmentId: environment.id,
            projectKey: route.params.projectKey,
          },
        }),
      variants: () =>
        VariantsTable(html, {
          flag,
          i18n,
          offVariant: current.config.offVariant,
        }),
    };

    return html.div.children(
      WhenChanged(html, {
        onEmit: { ChangedValue: () => Message.ChangedPart() },
        props: { value: part },
      }),
      html.div
        .class(
          "grid grid-cols-[minmax(0,1fr)_18.5rem] items-start gap-8 pt-5 max-wide:grid-cols-1"
        )
        .children(
          html.div.children(
            RightsNote(html, {
              adminsOnly: i18n.rich(
                "flag.rights.adminsOnly",
                { environment: (name) => html.bdi.children(name) },
                { environment: environment.name }
              ),
              i18n,
              rights,
            }),
            parts[part]()
          ),
          html.aside
            .class(
              "wide:sticky wide:top-20 max-wide:max-w-140 max-wide:border-t max-wide:border-line max-wide:pt-5"
            )
            .children(html.slots.aside)
        ),
      DraftDock(html, {
        onEmit: {
          PressedComplete: ({ row }) => Message.PressedComplete({ row }),
        },
        props: { current, entry, environment, flag, people, place, segments },
      })
    );
  },
});
