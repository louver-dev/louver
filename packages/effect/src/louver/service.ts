import type { FixedValues, FlagDefinition } from "@louver/core/definition";
import { fixedValue } from "@louver/core/definition";
import type { AnyContext } from "@louver/core/description/any-context";
import type {
  ContextFor,
  DescribedBy,
} from "@louver/core/description/context-for";
import type {
  DescribedContexts,
  Description,
  Descriptions,
} from "@louver/core/description/description";
import type { WrittenContext } from "@louver/core/ruleset/context";
import { copyContext } from "@louver/core/ruleset/copy-context";
import * as Arr from "effect/Array";
import type * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import type { DatabaseOptions } from "#effect/database/database-options.ts";
import { handlersOf, httpHandlerOf } from "#effect/http/handlers.ts";
import type { ServerOptions } from "#effect/server/server-options.ts";
import type { FlagChanges } from "#effect/types/flag-changes.ts";

import { followServer } from "./follow-server.ts";
import { inDatabase } from "./in-database.ts";
import type { FlagReader } from "./reader.ts";
import { readerOf } from "./reader.ts";

const isJson = Schema.is(Schema.Json);

/**
 * Identifies the service that changes the flags of `Self`.
 *
 * @typeParam Self - The service that reads the flags.
 */
export interface Changes<Self> {
  readonly changesOf: Self;
}

/**
 * The layers of a service, and the service that changes its flags.
 *
 * @typeParam Self - The service that reads the flags.
 * @typeParam Described - The attributes of each kind, if the app described them.
 */
export interface FlagLayers<Self, Described extends Descriptions | undefined> {
  /** The service that changes the flags. `layer` provides it, and `layerTest` does not. */
  readonly Changes: Context.Service<Changes<Self>, FlagChanges<Described>>;
  /** Says where the flags are. With `url` and `sdkKey`, they come from a Louver server, and nobody can change them here. With `database`, your app keeps them. */
  readonly layer: {
    /** Reads the flags of a Louver server over one connection, as long as the layer lives. Changes arrive at once. Use it in a process that keeps running, and not on Cloudflare Workers, because they end a connection after the answer. The layer does not wait for the server. Until the server answers, the first `get` takes up to 5 seconds, and you get the default values. If the connection is lost, the flags keep their last values. The log says why the server rejects the key, or why it does not answer. It has the same error only once, until new flags arrive. If it stays silent, this takes 45 seconds. */
    (options: ServerOptions): Layer.Layer<Self, Config.ConfigError>;
    /** Reads and changes the flags in the database of your app. The layer needs the services that `load` and `save` use. */
    <LoadError, LoadServices, SaveError, SaveServices>(
      options: DatabaseOptions<LoadError, LoadServices, SaveError, SaveServices>
    ): Layer.Layer<
      Changes<Self> | Self,
      never,
      Exclude<LoadServices | SaveServices, Scope.Scope>
    >;
  };
  /** Returns fixed values in tests, for example `layerTest([[newCheckout, true]])`. Pass the same flag objects that your code reads. All other flags have their default value. `forClient` leaves out values that are not JSON. */
  readonly layerTest: <Values extends readonly unknown[]>(
    values: FixedValues<Values>
  ) => Layer.Layer<Self>;
  /** Sets the user for each `get`, `changes` and `forClient` in an effect that does not name one. Louver reads `context` at the call of `withContext`. Use it once for each request, for example in a middleware. A stream from `changes` reads the user when it runs. If it runs after the effect, such as the body of a response, pass the user to `changes`. */
  readonly withContext: <
    UserContext extends AnyContext<UserContext> = WrittenContext,
  >(
    context: ContextFor<Described, UserContext>
  ) => <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
}

const fixedReader = <Values extends readonly unknown[]>(
  values: FixedValues<Values>
) => {
  const flags = Record.fromEntries(
    Arr.flatMap(values, ([{ key }, value]) =>
      isJson(value) ? [[key, value] as const] : []
    )
  );

  return {
    changes: <Value>(flag: FlagDefinition<Value>) =>
      Stream.concat(Stream.succeed(fixedValue(values, flag)), Stream.never),
    forClient: () => Effect.succeed({ flags }),
    get: <Value>(flag: FlagDefinition<Value>) =>
      Effect.succeed(fixedValue(values, flag)),
  };
};

/**
 * Makes the service that reads the flags of your app. Its `Changes` is the service that changes them. Make one for each environment.
 *
 * ```ts
 * class Flags extends Louver.Service<Flags>()("app/Flags") {}
 * ```
 *
 * @typeParam Self - The class itself.
 * @returns A function that takes the id of the service and, if you like, a description of your users.
 */
export const service =
  <Self>() =>
  <
    const Id extends string,
    const User extends Description | undefined = undefined,
    const Contexts extends Descriptions | undefined = undefined,
  >(
    id: Id,
    description: DescribedContexts<User, Contexts> = {}
  ) => {
    type Described = DescribedBy<User, Contexts>;

    const Reader = Context.Service<Self, FlagReader<Described>>()(id);

    const ChangesOfSelf = Context.Service<
      Changes<Self>,
      FlagChanges<Described>
    >()(`${id}/Changes`);

    const Visitor = Context.Reference<WrittenContext>(`${id}/Visitor`, {
      defaultValue: () => ({}),
    });

    function layer(
      options: ServerOptions
    ): Layer.Layer<Self, Config.ConfigError>;
    function layer<LoadError, LoadServices, SaveError, SaveServices>(
      options: DatabaseOptions<LoadError, LoadServices, SaveError, SaveServices>
    ): Layer.Layer<
      Changes<Self> | Self,
      never,
      Exclude<LoadServices | SaveServices, Scope.Scope>
    >;
    function layer<LoadError, LoadServices, SaveError, SaveServices>(
      options:
        | DatabaseOptions<LoadError, LoadServices, SaveError, SaveServices>
        | ServerOptions
    ) {
      if (options.database === undefined) {
        return followServer(options, description).pipe(
          Effect.map((source) => readerOf(source, Visitor)),
          Layer.effect(Reader)
        );
      }

      return inDatabase(options).pipe(
        Effect.map(({ changes, source }) => {
          const { handler, httpHandler } = handlersOf(source);

          return Context.make(Reader, readerOf(source, Visitor)).pipe(
            Context.add(ChangesOfSelf, { ...changes, handler }),
            Context.add(httpHandlerOf(ChangesOfSelf), httpHandler)
          );
        }),
        Layer.effectContext
      );
    }

    const layers: FlagLayers<Self, Described> = {
      layer,
      Changes: ChangesOfSelf,
      layerTest: (values) => Layer.succeed(Reader, fixedReader(values)),
      withContext: (context) =>
        Effect.provideService(Visitor, copyContext(context)),
    };

    return Object.assign(Reader, layers);
  };
