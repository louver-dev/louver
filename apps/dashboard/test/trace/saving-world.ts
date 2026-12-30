import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { isSameConfig } from "#dashboard/flag-config/config-changes.ts";
import { changesIn, isOutdated } from "#dashboard/flag-config/draft.ts";
import { emptyEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  DraftStep,
  SaveAnswer,
  answerSave,
  startSave,
  stepEntry,
} from "#dashboard/flag-config/drafts/draft-step.ts";
import { editedFlag } from "#test/setup/flag-config.ts";

import { configShown, editTo, begin as flagWorld } from "./draft-world.ts";
import type { Version } from "./draft-world.ts";
import { goOn, hearIn, keep } from "./saving-browser.ts";
import type { SavingTab, SavingWorld } from "./saving-browser.ts";

type Part = keyof ReturnType<typeof editTo>;

type Name = keyof SavingWorld["tabs"];

const { saved: start } = flagWorld;

const newTab: SavingTab = {
  answer: Option.none(),
  entry: { ...emptyEntry, newest: Option.some(start) },
  isBehind: false,
  isOpen: true,
  late: [],
  loaded: start,
  request: Option.none(),
  stored: {},
};

export const beginSaving: SavingWorld = {
  saved: start,
  stored: {},
  strays: [],
  tabs: { left: newTab, right: newTab },
  writes: 0,
};

const isSameVersion = (one: Version, other: Version) =>
  one.revision === other.revision && isSameConfig(one.config, other.config);

const requestOf = ({ config, revision }: Version) => ({
  config,
  expectedRevision: revision - 1,
});

const stepped = (tab: SavingTab, step: typeof DraftStep.Type) =>
  ({
    ...tab,
    entry: stepEntry(tab.entry, step, tab.loaded),
  }) satisfies SavingTab;

const inTab = (name: Name) => {
  const tabIn = (world: SavingWorld) =>
    Option.some(world.tabs[name]).pipe(
      Option.filter(({ isBehind }) => !isBehind)
    );

  const pageIn = (world: SavingWorld) =>
    Option.filter(tabIn(world), ({ isOpen }) => isOpen);

  const answered = (
    world: SavingWorld,
    choose: (tab: SavingTab) => Option.Option<typeof SaveAnswer.Type>
  ) =>
    Option.gen(function* () {
      const tab = yield* tabIn(world);
      const { result } = yield* tab.entry.running;
      const answer = yield* choose(tab);

      return keep(world, name, {
        ...tab,
        entry: answerSave(tab.entry, requestOf(result), answer),
      });
    });

  const change = (step: typeof DraftStep.Type) => (world: SavingWorld) =>
    pageIn(world).pipe(
      Option.filter(({ entry }) => Option.isNone(entry.running)),
      Option.map((tab) => goOn(world, name, stepped(tab, step)))
    );

  return {
    discard: (world: SavingWorld) =>
      Option.exists(
        world.tabs[name].entry.draft,
        (draft) => changesIn(draft).isChanged
      )
        ? change(DraftStep.Discarded())(world)
        : Option.none(),
    edit: (part: Part) => (world: SavingWorld) =>
      pageIn(world).pipe(
        Option.filter(
          ({ loaded }) => world.saved.revision <= loaded.revision + 1
        ),
        Option.map((tab) =>
          goOn(
            world,
            name,
            stepped(
              tab,
              DraftStep.Edited({
                edit: editTo(configShown(tab))[part],
                flag: editedFlag,
              })
            )
          )
        )
      ),
    giveUp: (world: SavingWorld) =>
      answered(world, () =>
        Option.some(SaveAnswer.Refused({ refusal: "unavailable" }))
      ),
    hear: (world: SavingWorld) =>
      Option.some(world.tabs[name]).pipe(
        Option.filter(({ isBehind }) => isBehind),
        Option.map((tab) => {
          const heard = hearIn(world, tab);

          const next = goOn(world, name, heard);

          return heard.isOpen && Option.isNone(heard.entry.newest)
            ? goOn(next, name, stepped(next.tabs[name], DraftStep.Looked()))
            : next;
        })
      ),
    leave: (world: SavingWorld) =>
      Option.map(pageIn(world), (tab) => ({
        ...world,
        tabs: { ...world.tabs, [name]: { ...tab, isOpen: false } },
      })),
    load: (world: SavingWorld) =>
      tabIn(world).pipe(
        Option.filter(
          ({ isOpen, loaded }) =>
            !isOpen || loaded.revision < world.saved.revision
        ),
        Option.map((tab) =>
          goOn(
            world,
            name,
            stepped(
              { ...tab, isOpen: true, loaded: world.saved },
              DraftStep.Looked()
            )
          )
        )
      ),
    receive: (world: SavingWorld) => answered(world, ({ answer }) => answer),
    receiveLate: (world: SavingWorld) =>
      Option.gen(function* () {
        const tab = yield* tabIn(world);
        const { answer, save } = yield* Arr.head(tab.late);

        return goOn(world, name, {
          ...tab,
          entry: answerSave(tab.entry, requestOf(save), answer),
          late: Arr.drop(tab.late, 1),
        });
      }),
    save: (world: SavingWorld) =>
      Option.gen(function* () {
        const tab = yield* pageIn(world);
        const { entry } = yield* startSave(tab.entry);
        const { result } = yield* entry.running;

        yield* Option.liftPredicate(
          result,
          (next) => !isSameVersion(next, world.saved)
        );

        return keep(world, name, {
          ...tab,
          entry,
          request: Option.some(result),
        });
      }),
    serve: (world: SavingWorld) =>
      Option.map(world.tabs[name].request, (request) => {
        const isNext = request.revision === world.saved.revision + 1;

        return {
          ...world,
          saved: isNext ? request : world.saved,
          tabs: {
            ...world.tabs,
            [name]: {
              ...world.tabs[name],
              answer: Option.some(
                isNext
                  ? SaveAnswer.Saved({ result: request })
                  : SaveAnswer.Refused({ refusal: "conflict" })
              ),
              request: Option.none(),
            },
          },
        } satisfies SavingWorld;
      }),
    takeOver: (world: SavingWorld) =>
      Option.exists(world.tabs[name].entry.draft, (draft) =>
        isOutdated(draft, world.tabs[name].loaded)
      )
        ? change(DraftStep.TookOver())(world)
        : Option.none(),
  };
};

const left = inTab("left");
const right = inTab("right");

/** What can happen next. Each one is nothing when it cannot happen now. */
export const savingActions = {
  discardLeft: left.discard,
  discardRight: right.discard,
  editLeftRules: left.edit("rules"),
  editLeftSwitch: left.edit("switch"),
  editRightRules: right.edit("rules"),
  editRightSwitch: right.edit("switch"),
  giveUpLeft: left.giveUp,
  giveUpRight: right.giveUp,
  hearLeft: left.hear,
  hearRight: right.hear,
  leaveLeft: left.leave,
  leaveRight: right.leave,
  loadLeft: left.load,
  loadRight: right.load,
  receiveLateLeft: left.receiveLate,
  receiveLateRight: right.receiveLate,
  receiveLeft: left.receive,
  receiveRight: right.receive,
  saveLeft: left.save,
  saveRight: right.save,
  serveLate: (world) =>
    Option.map(
      Arr.findFirst(
        world.strays,
        ({ revision }) => revision === world.saved.revision + 1
      ),
      (saved) => ({ ...world, saved })
    ),
  serveLeft: left.serve,
  serveRight: right.serve,
  takeOverLeft: left.takeOver,
  takeOverRight: right.takeOver,
} satisfies Record<string, (world: SavingWorld) => Option.Option<SavingWorld>>;
