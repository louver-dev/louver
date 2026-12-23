import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { run } from "./run.ts";

const list = Effect.fnUntraced(function* (command: string) {
  const output = yield* run(command);
  const lines = output.trim().split("\n");

  return Map.groupBy(lines, (line) => line.split(" ")[0]);
});

const names = (lines: readonly string[] = []) =>
  lines.map((line) => line.split(/ +/u)[1] ?? line);

export const semguardOff = Effect.gen(function* () {
  const rules = yield* list("semguard rules");
  const packs = yield* list("semguard rules --packs");

  const fs = yield* FileSystem.FileSystem;
  const files = yield* fs.readDirectory(".semguard/rules");
  const active = new Set(names(rules.get("error")));

  return {
    off: [
      ...[...rules].flatMap(([state, lines]) =>
        state === "error" ? [] : names(lines)
      ),
      ...files.flatMap((file) => {
        const rule = file.replace(/\.dl$/u, "");

        return active.has(rule) ? [] : [rule];
      }),
      ...names(packs.get("-")).map((name) => `pack:${name}`),
    ],
    packs: names(packs.get("on")),
  };
});
