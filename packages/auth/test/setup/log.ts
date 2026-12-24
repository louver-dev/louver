import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";

/** Everything that was logged, oldest first. */
export class Log extends Context.Service<Log, readonly string[]>()(
  "@louver/auth/test/setup/log"
) {
  static readonly layer = Layer.unwrap(
    Effect.sync(() => {
      const lines: string[] = [];

      return Layer.merge(
        Layer.succeed(this, lines),
        Logger.layer([
          Logger.map(Logger.formatJson, (line) => {
            lines.push(line);
          }),
        ])
      );
    })
  );
}

/** The setup codes in the log, oldest first. */
export const setupCodes = Effect.map(Log, (lines) =>
  Arr.flatMapNullishOr(
    lines,
    (line) => /setup code (?<code>[\da-f]{32})/u.exec(line)?.[1]
  )
);
