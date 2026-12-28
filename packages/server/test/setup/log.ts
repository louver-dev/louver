import * as Logger from "effect/Logger";

/** Adds each line of the log to `lines` as JSON. */
export const logTo = (lines: string[]) =>
  Logger.layer([
    Logger.map(Logger.formatJson, (line) => {
      lines.push(line);
    }),
  ]);
