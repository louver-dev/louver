import type { EntryTimesSchema } from "@louver/contracts/audit/entry-times";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";

import {
  changesIn,
  nothingPicked,
  pickTime,
  sendTimes,
  settleTimes,
} from "#dashboard/projects/audit-log/entry-times/picked-times.ts";
import type { PickedTimesSchema } from "#dashboard/projects/audit-log/entry-times/picked-times.ts";

import { recordWorld, stepsOf } from "./record-world.ts";

type Times = typeof EntryTimesSchema.Type;

type Kind = keyof Times;

interface World {
  readonly known: Times;
  readonly isServed: boolean;
  readonly saved: Times;
  readonly times: typeof PickedTimesSchema.Type;
}

const start = { others: "30 days", signIns: "30 days" } as const;

const begin: World = {
  known: start,
  isServed: false,
  saved: start,
  times: nothingPicked,
};

const when = stepsOf<World>();

const picks = (kind: Kind, time: Times[Kind]) =>
  when(
    ({ known, times }) => ({ ...known, ...changesIn(times) })[kind] !== time,
    (world) => ({
      ...world,
      times: pickTime(world.times, { kind, time, saved: world.known }),
    })
  );

const othersSave = (kind: Kind, time: Times[Kind]) =>
  when(
    ({ saved }) => saved[kind] !== time,
    (world) => ({ ...world, saved: { ...world.saved, [kind]: time } })
  );

const isOver = ({ times }: World) =>
  times.stage === "saved" || times.stage === "unsure";

const endAs = (world: World, stage: World["times"]["stage"]) => ({
  ...world,
  isServed: false,
  times: { ...world.times, stage },
});

const actions = {
  lose: when(
    ({ times }) => times.stage === "running",
    (world) => endAs(world, "unsure")
  ),
  othersSaveOthersDays: othersSave("others", "30 days"),
  othersSaveOthersForever: othersSave("others", "forever"),
  othersSaveSignInsDays: othersSave("signIns", "30 days"),
  othersSaveSignInsForever: othersSave("signIns", "forever"),
  pickOthersDays: picks("others", "30 days"),
  pickOthersForever: picks("others", "forever"),
  pickSignInsDays: picks("signIns", "30 days"),
  pickSignInsForever: picks("signIns", "forever"),
  receive: when(
    ({ isServed }) => isServed,
    (world) => endAs(world, "saved")
  ),
  refresh: when(
    (world) => isOver(world) || !Equal.equals(world.known, world.saved),
    (world) => ({
      ...world,
      known: world.saved,
      times: isOver(world)
        ? settleTimes(world.times, world.saved)
        : world.times,
    })
  ),
  save: when(
    ({ times }) => times.stage === "idle" && !Equal.equals(times.picked, {}),
    (world) => ({ ...world, times: sendTimes(world.times) })
  ),
  serve: when(
    ({ isServed, times }) => times.stage === "running" && !isServed,
    (world) => ({
      ...world,
      isServed: true,
      saved: { ...world.saved, ...changesIn({ ...world.times, picked: {} }) },
    })
  ),
} satisfies Record<string, (world: World) => Option.Option<World>>;

const nameOf = (time: Times[Kind]) => (time === "forever" ? "forever" : "days");

const requests = {
  idle: "Nothing",
  running: "Sent",
  saved: "Confirmed",
  unsure: "Unsure",
} as const;

const pickOf = (pick: World["times"]["picked"][Kind]) =>
  pick === undefined
    ? Option.getOrNull(Option.none())
    : { from: nameOf(pick.from), to: nameOf(pick.to) };

const savedByKind = ({ others, signIns }: Times) => [
  ["others", nameOf(others)],
  ["sign_ins", nameOf(signIns)],
];

const picksByKind = ({ others, signIns }: World["times"]["picked"]) => [
  ["others", pickOf(others)],
  ["sign_ins", pickOf(signIns)],
];

export const {
  like: likeTheTimes,
  recordAny: recordAnyTimes,
  recordSteps: recordTimes,
} = recordWorld({
  actions,
  begin,
  args: ["others", "sign_ins", "days", "forever"],
  model: "picks",
  observe: ({ isServed, known, saved, times }) => ({
    request: isServed ? "Served" : requests[times.stage],
    page: {
      known: savedByKind(known),
      picked: picksByKind(times.picked),
      sent: picksByKind(times.sent),
    },
    saved: savedByKind(saved),
  }),
});
