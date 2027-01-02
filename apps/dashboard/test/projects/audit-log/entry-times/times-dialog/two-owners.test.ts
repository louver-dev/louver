import { layer } from "@effect/vitest";
import type { EntryTimeSchema } from "@louver/contracts/audit/entry-times";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";

import {
  pageAt,
  startLog,
  timesDialog,
} from "#test/projects/audit-log/entry-times/parts.ts";
import { openApp } from "#test/setup/browser.ts";
import { entryOf } from "#test/setup/louver/audit-log.ts";
import { lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";

const { cases } = AuditEventSchema;

const { dialog, loss, noLoss, opener, others, problem, save, signIns } =
  timesDialog;

const shared = startLog();

const otherOwnerPicks = (time: typeof EntryTimeSchema.Type) =>
  Ref.update(shared, (entries) =>
    Arr.append(
      entries,
      entryOf(
        entries.length + 1,
        cases["auditLog.timesSet"].make({ others: "forever", signIns: time })
      )
    )
  );

layer(Layer.suspend(() => pageAt("/audit-log", shared)))(
  "the times of two owners",
  (it) => {
    it.effect("counts and keeps what the other one has changed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(opener);

        yield* app.change(signIns, "forever");

        yield* app.change(signIns, "90 days");

        yield* otherOwnerPicks("30 days");

        yield* app.change(others, "365 days");

        yield* app.expect(loss("3 entries are")).toExist();

        yield* app.click(save);

        yield* app.click(opener);

        yield* app.expect(signIns).toHaveValue("30 days");

        yield* app.expect(others).toHaveValue("365 days");
      })
    );

    it.effect("does not go back to an answer from before the change", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* otherOwnerPicks("90 days");

        yield* app.click(opener);

        yield* app.change(others, "730 days");

        yield* app.expect(noLoss).toExist();

        yield* otherOwnerPicks("30 days");

        yield* app.change(others, "365 days");

        yield* app.change(others, "730 days");

        yield* app.expect(loss("1 entry is")).toExist();

        yield* app.expect(signIns).toHaveValue("30 days");
      })
    );

    it.effect("changes nothing when the person goes back to the old time", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* otherOwnerPicks("90 days");

        yield* app.click(opener);

        yield* app.change(signIns, "30 days");

        yield* otherOwnerPicks("180 days");

        yield* app.change(others, "365 days");

        yield* app.expect(loss("3 entries are")).toExist();

        yield* app.change(signIns, "90 days");

        yield* app.expect(signIns).toHaveValue("180 days");

        yield* app.expect(loss("2 entries are")).toExist();
      })
    );

    it.effect("saves only what the person has changed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* otherOwnerPicks("90 days");

        yield* app.click(opener);

        yield* app.change(others, "365 days");

        yield* app.expect(loss("2 entries are")).toExist();

        yield* otherOwnerPicks("180 days");

        yield* app.click(save);

        yield* app.expect(dialog).toBeAbsent();

        yield* app.click(opener);

        yield* app.expect(signIns).toHaveValue("180 days");

        yield* app.expect(others).toHaveValue("365 days");
      })
    );

    it.effect("lets a later save of the other one count", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* otherOwnerPicks("90 days");

        yield* app.click(opener);

        yield* app.change(signIns, "180 days");

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* app.change(others, "1825 days");

        yield* lateAnswer;

        yield* otherOwnerPicks("forever");

        yield* Ref.set(mood, "well");

        yield* lateAnswer;

        yield* app.expect(signIns).toHaveValue("forever");

        yield* app.expect(others).toHaveValue("1825 days");
      })
    );

    it.effect.each(["late", "mumbling"] as const)(
      "does not send a time again that is saved, with a server that is %s",
      (slow) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* otherOwnerPicks("90 days");

          yield* app.click(opener);

          yield* app.change(signIns, "180 days");

          yield* Ref.set(mood, slow);

          yield* app.click(save);

          yield* Ref.set(mood, "well");

          yield* app.change(others, "1825 days");

          yield* lateAnswer;

          yield* app.expect(problem).toHaveText("");

          yield* otherOwnerPicks("forever");

          yield* app.change(others, "730 days");

          yield* app.click(save);

          yield* app.expect(dialog).toBeAbsent();

          yield* app.click(opener);

          yield* app.expect(signIns).toHaveValue("forever");

          yield* app.expect(others).toHaveValue("730 days");
        })
    );
  }
);
