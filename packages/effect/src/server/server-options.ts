import type * as Config from "effect/Config";
import type * as Redacted from "effect/Redacted";

/** The settings of `layer` for flags from a Louver server. */
export interface ServerOptions {
  /** The address of a Louver server, or of another app that serves its flags, for example `https://louver.example.com`. If that app has a path before `/louver/sdk/`, such as `/api`, add it here. Anything but a whole address stops the layer with a `TypeError`. */
  readonly url: string;
  /** An SDK key of the kind `server`, for example `Config.Redacted("LOUVER_KEY")`. It is secret, because it can read all rules. If it is not in the configuration, the layer fails with a `ConfigError`. Anything but the characters of an SDK key stops the layer with a `TypeError`. */
  readonly sdkKey: Config.Config<Redacted.Redacted>;
  /** Leave it out if you pass `url` and `sdkKey`. */
  readonly database?: never;
  /** Leave it out if you pass `url` and `sdkKey`, because the server sends each change at once. */
  readonly refreshSeconds?: never;
}
