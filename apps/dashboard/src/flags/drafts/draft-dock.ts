import { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as UiSchema from "effect/ui/UiSchema";

import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { changesIn, isOutdated } from "#dashboard/flag-config/draft.ts";
import {
  DraftEntrySchema,
  Outcome,
} from "#dashboard/flag-config/drafts/draft-entry.ts";
import { DraftStep } from "#dashboard/flag-config/drafts/draft-step.ts";
import { Drafts, DraftsMessage } from "#dashboard/flag-config/drafts/drafts.ts";
import {
  VersionPropsSchema,
  refusalText,
  wordsOf,
} from "#dashboard/flag-config/drafts/owner.ts";
import { changeWords } from "#dashboard/flags/change-words.ts";
import { segmentNameOf } from "#dashboard/projects/name-of.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { DraftBar, canUndoTwice } from "./draft-bar.ts";
import { OutcomeBar } from "./outcome-bar.ts";
import { OutdatedDraft } from "./outdated-draft.ts";
import { ReviewDialog } from "./review-dialog.ts";

const Dock = Html.ref("DraftDock", "section");

const focusDock = HtmlCommand.focus(Dock, () => Component.noop);

const Events = UiSchema.TaggedEnum({
  PressedComplete: { row: Schema.String },
});

const Message = UiSchema.TaggedEnum({
  ChangedReview: {},
  PressedComplete: { row: Schema.String },
  PressedSave: {},
  SteppedDraft: { step: DraftStep },
  ToggledReview: { isOpen: Schema.Boolean },
});

const PropsSchema = Schema.Struct({
  ...VersionPropsSchema.fields,
  entry: DraftEntrySchema,
  environment: EnvironmentSchema,
});

const canReview = ({
  current,
  entry,
}: Pick<typeof PropsSchema.Type, "current" | "entry">) =>
  Option.exists(entry.draft, (draft) => {
    const { isChanged, unfinished } = changesIn(draft);

    return isChanged && unfinished.length === 0 && !isOutdated(draft, current);
  });

/**
 * Stands at the lower edge of the window while there is a draft. It says what the draft changes,
 * lets the person review and save it, and afterwards says how it went. The review also shows what
 * is in the slot `review`, below the changes.
 */
export const DraftDock = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ isReviewing: Schema.Boolean }),
  name: "DraftDock",
  props: PropsSchema,
  reads: { i18n: Texts },
  restore: false,
  slots: ["review"],
}).make({
  init: () => ({ isReviewing: false }),
  subscriptions: ({ props }) => [
    canReview(props) &&
      HtmlSubscription.shortcuts([
        {
          key: "Enter",
          message: Message.ToggledReview({ isOpen: true }),
          mod: true,
          whileTyping: true,
        },
      ]),
  ],
  update: {
    ChangedReview: (state) =>
      state.model.isReviewing && !canReview(state.props)
        ? state.evolve({ isReviewing: false }).run(focusDock)
        : state.model,
    PressedComplete: (state, { row }) =>
      state.emit(Events.PressedComplete({ row })),
    PressedSave: (state) =>
      state.send(
        Drafts,
        DraftsMessage.PressedSave({ place: state.props.place })
      ),
    SteppedDraft: (state, { step }) => {
      const next = state.send(
        Drafts,
        DraftsMessage.SteppedDraft({
          step,
          current: state.props.current,
          flagKey: state.props.flag.key,
          place: state.props.place,
        })
      );

      const staysOnButton =
        DraftStep.guards.Undone(step) &&
        Option.exists(state.props.entry.draft, canUndoTwice);

      return staysOnButton ? next : next.run(focusDock);
    },
    ToggledReview: (state, { isOpen }) => state.evolve({ isReviewing: isOpen }),
  },
  view: (html, { isReviewing }) => {
    const { current, entry, environment, flag, people, place, segments } =
      html.props;

    const { i18n } = html.reads;
    const { draft, outcome } = entry;
    const isSaving = Option.isSome(entry.running);

    const problem = Option.flatMap(
      outcome,
      Outcome.matchOrElse(
        {
          Refused: ({ refusal }) =>
            Option.some(refusalText(i18n, flag, refusal)),
        },
        () => Option.none<string>()
      )
    );

    const open = Option.filter(draft, (known) => changesIn(known).isChanged);

    const words = Option.match(open, {
      onNone: () => [],
      onSome: (known) =>
        Arr.map(changesIn(known).changes, (change) =>
          changeWords(change, {
            flag,
            i18n,
            segmentName: segmentNameOf(segments),
          })
        ),
    });

    const step = (next: typeof DraftStep.Type) =>
      Message.SteppedDraft({ step: next });

    const content = Option.match(open, {
      onNone: () =>
        Option.match(outcome, {
          onNone: () => false as const,
          onSome: (known) =>
            OutcomeBar(html, {
              environment,
              flag,
              i18n,
              onClose: step(DraftStep.Closed()),
              onTakeBack: Outcome.matchOrElse(
                {
                  Discarded: () => step(DraftStep.BroughtBack()),
                  Saved: ({ before }) =>
                    step(
                      DraftStep.Edited({
                        flag,
                        edit: ConfigEdit.Replaced({ config: before }),
                      })
                    ),
                },
                () => step(DraftStep.Closed())
              ),
              outcome: known,
            }),
        }),
      onSome: (known) =>
        isOutdated(known, current)
          ? OutdatedDraft(html, {
              onEmit: {
                DiscardedDraft: () => step(DraftStep.Discarded()),
                TookOverDraft: () => step(DraftStep.TookOver()),
              },
              props: {
                base: known.base,
                current,
                flag,
                isSaving,
                people,
                place,
                segments,
              },
            })
          : DraftBar(html, {
              i18n,
              isSaving,
              problem,
              words,
              draft: known,
              onComplete: (row) => Message.PressedComplete({ row }),
              onDiscard: step(DraftStep.Discarded()),
              onReview: Message.ToggledReview({ isOpen: true }),
              onUndo: step(DraftStep.Undone()),
            }),
    });

    return html.div.class("contents").children(
      WhenChanged(html, {
        onEmit: { ChangedValue: () => Message.ChangedReview() },
        props: { value: canReview({ current, entry }) },
      }),
      html.section
        .ref(Dock)
        .attrs({
          "aria-label": editorTexts(i18n).text("draft.label"),
          "aria-live": "polite",
          tabindex: "-1",
        })
        .class(
          "sticky bottom-4 z-1 outline-none max-tablet:bottom-0 max-tablet:-mx-4"
        )
        .children(
          content !== false &&
            html.div
              .class(
                "mt-5 rounded-lg border border-edge bg-panel px-4 py-3 shadow-lg max-tablet:rounded-none max-tablet:border-x-0 max-tablet:border-b-0 max-tablet:pb-safe-3"
              )
              .children(content)
        ),
      ReviewDialog(html, {
        environment,
        i18n,
        isSaving,
        problem,
        changes: words,
        lead: wordsOf(i18n, flag).review,
        more: [html.slots.review],
        isOpen: isReviewing && canReview({ current, entry }),
        onSave: Message.PressedSave(),
        onToggle: (isOpen) => Message.ToggledReview({ isOpen }),
      })
    );
  },
});
