import * as Num from "effect/Number";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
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
import { VersionPropsSchema } from "#dashboard/flag-config/drafts/owner.ts";
import { DraftDock } from "#dashboard/flags/drafts/draft-dock.ts";
import { OpenRows } from "#dashboard/flags/editor/editor-message.ts";
import { RightsNote } from "#dashboard/flags/flag-view/rights-note.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { MembersPart } from "#dashboard/segments/members/members-part.ts";
import { segmentOwner } from "#dashboard/segments/members/segment-owner.ts";
import { knownWith } from "#dashboard/segments/uses/known-uses.ts";
import {
  AffectedFlags,
  UsesPart,
  flagsUsing,
} from "#dashboard/segments/uses/uses-part.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { SegmentHistory } from "./segment-history.ts";
import { SegmentPropsSchema } from "./segment-props.ts";

const Message = UiSchema.TaggedEnum({
  ChangedOpenRows: { open: Schema.Array(Schema.String) },
  ChangedPart: {},
  EditedConfig: { edit: ConfigEdit },
  PressedComplete: { row: Schema.String },
  PressedRetry: {},
});

/** The members, the uses or the history of a segment in an environment, with the draft of the person. */
export const SegmentParts = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    rows: OpenRows.Schema,
  }),
  name: "SegmentParts",
  props: Schema.Struct({
    ...Struct.pick(VersionPropsSchema.fields, ["current", "people", "place"]),
    ...Struct.pick(SegmentPropsSchema.fields, [
      "environment",
      "flags",
      "knownUses",
      "rights",
      "route",
      "segment",
    ]),
  }),
  reads: { drafts: Drafts, i18n: Texts },
}).make({
  init: () => ({ attempt: 0, rows: OpenRows.none }),
  update: {
    ChangedOpenRows: (state, { open }) =>
      state.evolve({ rows: Struct.assign({ open }) }),
    ChangedPart: (state) =>
      state.props.route.search.view === undefined
        ? state.model
        : state.evolve({ rows: Struct.assign(OpenRows.answered) }),
    EditedConfig: (state, { edit }) => {
      const { current, place, segment } = state.props;

      return state.send(
        Drafts,
        DraftsMessage.SteppedDraft({
          current,
          place,
          flagKey: segment.key,
          step: DraftStep.Edited({
            edit,
            flag: segmentOwner(state.reads.i18n, segment),
          }),
        })
      );
    },
    PressedComplete: (state, { row }) => {
      const { params, search } = state.props.route;

      const next = state.evolve({ rows: (rows) => OpenRows.ask(rows, row) });

      return search.view === undefined
        ? next
        : next.run(
            Router.push(
              AppRoute,
              AppRoute.Segment({ params, search: Struct.pick(search, ["env"]) })
            ).pipe(Command.asNoop)
          );
    },
    PressedRetry: (state) => state.evolve({ attempt: Num.increment }),
  },
  view: (html, { attempt, rows }) => {
    const { current, environment, flags, people, place } = html.props;
    const { knownUses, rights, route, segment } = html.props;
    const { drafts, i18n } = html.reads;
    const { rich } = segmentsTexts(i18n);
    const entry = entryAt(drafts, place);
    const canEdit = rights === "edit";

    const shared = {
      current,
      flag: segmentOwner(i18n, segment),
      segments: [],
    };

    const uses = {
      environment,
      i18n,
      flags: flagsUsing(segment.uses, { environment, flags }),
      known: knownWith(knownUses, segment.uses, flags),
      projectKey: route.params.projectKey,
    };

    const inBold = { environment: (name: string) => html.bdi.children(name) };
    const here = { environment: environment.name };

    const parts = {
      history: () =>
        current.revision === 0
          ? html.p
              .class("text-soft")
              .children(rich("history.empty", inBold, here))
          : guardedSection(
              html,
              SegmentHistory(html, {
                onEmit: {
                  RequestedRestore: ({ config }) =>
                    Message.EditedConfig({
                      edit: ConfigEdit.Replaced({ config }),
                    }),
                },
                key: `${route.search.revision}`,
                props: {
                  ...shared,
                  canEdit,
                  environment,
                  people,
                  place,
                  route,
                },
              }),
              { attempt, onRetry: Message.PressedRetry() }
            ),
      members: () =>
        MembersPart(html, {
          ...shared,
          ...rows,
          canEdit,
          i18n,
          draft: entry.draft,
          onEdit: (edit) => Message.EditedConfig({ edit }),
          onOpen: (open) => Message.ChangedOpenRows({ open }),
        }),
      uses: () => UsesPart(html, uses),
    };

    const part = route.search.view ?? "members";

    return html.div.children(
      WhenChanged(html, {
        onEmit: { ChangedValue: () => Message.ChangedPart() },
        props: { value: part },
      }),
      html.div.class("max-w-230 pt-5").children(
        RightsNote(html, {
          adminsOnly: rich("rights", inBold, here),
          i18n,
          rights,
        }),
        parts[part]()
      ),
      DraftDock(html, {
        onEmit: {
          PressedComplete: ({ row }) => Message.PressedComplete({ row }),
        },
        props: { ...shared, entry, environment, people, place },
        slots: { review: AffectedFlags(html, uses) },
      })
    );
  },
});
