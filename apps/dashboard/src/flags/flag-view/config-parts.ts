import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { Texts } from "../../i18n.ts";
import { RightsSchema } from "../../projects/can-edit.ts";
import { AppRoute } from "../../routes.ts";
import { DraftDock } from "../drafts/draft-dock.ts";
import { DraftStep } from "../drafts/draft-step.ts";
import { Drafts, DraftsMessage, entryAt } from "../drafts/drafts.ts";
import { FlagHistory } from "../history/flag-history.ts";
import { partOf, rulesRoute } from "./flag-part.ts";
import { RightsNote } from "./rights-note.ts";
import { RulesPart } from "./rules-part.ts";
import { VariantsTable } from "./variants-table.ts";

const Message = UiSchema.TaggedEnum({
  Edited: { edit: ConfigEdit },
  PressedComplete: { rule: Schema.String },
  ToggledRow: { row: Schema.String },
});

/** A flag in an environment, with everything that is loaded for it. */
export const ConfigPropsSchema = Schema.Struct({
  current: CurrentConfigSchema,
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  flag: FlagOverviewSchema,
  people: Schema.Array(UserSchema),
  place: FlagConfigRefSchema,
  rights: RightsSchema,
  route: AppRoute.subset(["Flag"]),
  segments: Schema.Array(ProjectSegmentSchema),
});

/** The rules, the variants or the history of a flag in an environment, with the draft of the person. The `aside` stands beside them, or below where there is little room. */
export const ConfigParts = Html.component({
  message: Message,
  model: Schema.Struct({
    asked: Schema.Struct({ count: Schema.Natural, rule: Schema.String }),
    open: Schema.Array(Schema.String),
  }),
  name: "ConfigParts",
  props: Schema.Struct({
    ...ConfigPropsSchema.fields,
    /** The row that decided about the answer for a person, to light it up. */
    decidingRow: Schema.Option(Schema.String),
  }),
  reads: { drafts: Drafts, i18n: Texts },
  slots: ["aside"],
}).make({
  init: () => ({ asked: { count: 0, rule: "" }, open: [] }),
  update: {
    Edited: (state, { edit }) => {
      const { current, flag, place } = state.props;

      return state.send(
        Drafts,
        DraftsMessage.Stepped({
          current,
          place,
          step: DraftStep.Edited({ edit, flag }),
        })
      );
    },
    PressedComplete: (state, { rule }) => {
      const { search } = state.props.route;

      const next = state.evolve({
        asked: ({ count }) => ({ count: count + 1, rule }),
        open: (open) => Arr.union(open, [rule]),
      });

      return partOf(search) === "rules"
        ? next
        : next.run(
            Router.push(AppRoute, rulesRoute(state.props.route)).pipe(
              Command.asNoop
            )
          );
    },
    ToggledRow: (state, { row }) =>
      state.evolve({
        open: (open) =>
          Arr.contains(open, row)
            ? Arr.filter(open, (known) => known !== row)
            : [...open, row],
      }),
  },
  view: (html, { asked, open }) => {
    const { current, environment, flag, people, place, rights, route } =
      html.props;

    const { decidingRow, environments, segments } = html.props;
    const { drafts, i18n } = html.reads;
    const entry = entryAt(drafts, place);
    const canEdit = rights === "edit";

    const parts = {
      history: () =>
        FlagHistory(html, {
          onEmit: {
            Restored: ({ config }) =>
              Message.Edited({ edit: ConfigEdit.Replaced({ config }) }),
          },
          props: {
            canEdit,
            environment,
            flag,
            people,
            revision: current.revision,
          },
        }),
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
          draft: entry.draft,
          environments: Arr.filter(
            environments,
            ({ id }) => id !== environment.id
          ),
          onEdit: (edit) => Message.Edited({ edit }),
          onToggle: (row) => Message.ToggledRow({ row }),
        }),
      variants: () =>
        VariantsTable(html, {
          flag,
          i18n,
          offVariant: current.config.offVariant,
        }),
    };

    return html.div.children(
      html.div
        .class(
          "grid grid-cols-[minmax(0,1fr)_18.5rem] items-start gap-8 pt-5 max-wide:grid-cols-1"
        )
        .children(
          html.div.children(
            RightsNote(html, { environment, i18n, rights }),
            parts[partOf(route.search)]()
          ),
          html.aside
            .class(
              "wide:sticky wide:top-20 max-wide:max-w-140 max-wide:border-t max-wide:border-line max-wide:pt-5"
            )
            .children(html.slots.aside)
        ),
      DraftDock(html, {
        onEmit: {
          PressedComplete: ({ rule }) => Message.PressedComplete({ rule }),
        },
        props: { current, entry, environment, flag, people, place, segments },
      })
    );
  },
});
