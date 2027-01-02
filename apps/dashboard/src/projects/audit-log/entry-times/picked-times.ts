import type { EntryTimesSchema } from "@louver/contracts/audit/entry-times";
import { EntryTimeSchema } from "@louver/contracts/audit/entry-times";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

const PickSchema = Schema.Struct({
  from: EntryTimeSchema,
  to: EntryTimeSchema,
});

const PicksSchema = Schema.Struct({
  others: Schema.optionalKey(PickSchema),
  signIns: Schema.optionalKey(PickSchema),
});

/**
 * What a person has picked and not saved yet, each with the time that they saw before. `sent` is what the
 * last save has. It stays until an answer of the server is newer than the save, and `stage` says what the page
 * knows about the save until then: it is `running`, `saved`, or `unsure` because its answer got lost.
 */
export const PickedTimesSchema = Schema.Struct({
  picked: PicksSchema,
  sent: PicksSchema,
  stage: Schema.Literals(["idle", "running", "saved", "unsure"]),
});

/** The start, when the dialog opens. */
export const nothingPicked: typeof PickedTimesSchema.Type = {
  picked: {},
  sent: {},
  stage: "idle",
};

type ByKind = Record.ReadonlyRecord<string, typeof PickSchema.Type>;

/** What the person wants to have, as far as it is not saved for sure. */
export const changesIn = ({ picked, sent }: typeof PickedTimesSchema.Type) => {
  const picks: ByKind = { ...sent, ...picked };

  return Record.map(picks, ({ to }) => to);
};

/** Picks a time. A pick that goes back to what the person saw before is no change any more, so a newer time of somebody else can count. */
export const pickTime = (
  times: typeof PickedTimesSchema.Type,
  choice: {
    readonly kind: keyof typeof EntryTimesSchema.Type;
    readonly saved: typeof EntryTimesSchema.Type;
    readonly time: typeof EntryTimeSchema.Type;
  }
) => {
  const { kind, saved, time } = choice;
  const { picked, sent } = times;
  const from = picked[kind]?.from ?? sent[kind]?.to ?? saved[kind];

  return {
    ...times,
    picked:
      from === time
        ? Struct.omit(picked, [kind])
        : { ...picked, [kind]: { from, to: time } },
  };
};

/** Every pick is on its way. The person can go on and pick for the next save. */
export const sendTimes = ({ picked }: typeof PickedTimesSchema.Type) => ({
  picked: {},
  sent: picked,
  stage: "running" as const,
});

/** Compares a save that is over with the times that the server had after it. What it does not have waits for the next save, except where the person picked again. */
export const settleTimes = (
  times: typeof PickedTimesSchema.Type,
  saved: typeof EntryTimesSchema.Type
) => {
  const { picked, sent }: Record.ReadonlyRecord<"picked" | "sent", ByKind> =
    times;

  const now: Record.ReadonlyRecord<string, string> = saved;

  const missing =
    times.stage === "saved"
      ? {}
      : Record.filter(sent, ({ to }, kind) => to !== now[kind]);

  const open = Record.union(missing, picked, ({ from }, { to }) => ({
    from,
    to,
  }));

  return {
    picked: Record.filter(open, ({ from, to }) => from !== to),
    sent: {},
    stage: "idle" as const,
  };
};
