import type { FlagDefinition } from "@louver/core/definition";
import { fixedValue } from "@louver/core/definition";
import type { DescribedBy } from "@louver/core/description/context-for";
import type {
  DescribedContexts,
  Description,
  Descriptions,
} from "@louver/core/description/description";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";

import type { DatabaseOptions } from "#effect/database.ts";
import type { FixedValues, FlagChanges } from "#effect/types.ts";

import { inDatabase } from "./in-database.ts";
import type { FlagReader } from "./reader.ts";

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
  /** Reads and changes the flags in the database of your app. The layer needs the services that `load` and `save` use. */
  readonly layer: <LoadError, LoadServices, SaveError, SaveServices>(
    options: DatabaseOptions<LoadError, LoadServices, SaveError, SaveServices>
  ) => Layer.Layer<
    Changes<Self> | Self,
    never,
    Exclude<LoadServices | SaveServices, Scope.Scope>
  >;
  /** Returns fixed values in tests, for example `layerTest([[newCheckout, true]])`. Pass the same flag objects that your code reads. All other flags have their default value. `forClient` leaves out values that are not JSON. */
  readonly layerTest: <Values extends readonly unknown[]>(
    values: FixedValues<Values>
  ) => Layer.Layer<Self>;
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
    forClient: () => Effect.succeed({ flags }),
    get: <Value>(flag: FlagDefinition<Value>) =>
      Effect.succeed(fixedValue(values, flag)),
  };
};

/**
 * Makes the service of an app that reads flags.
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
    _description: DescribedContexts<User, Contexts> = {}
  ) => {
    type Described = DescribedBy<User, Contexts>;

    const Reader = Context.Service<Self, FlagReader<Described>>()(id);

    const ChangesOfSelf = Context.Service<
      Changes<Self>,
      FlagChanges<Described>
    >()(`${id}/Changes`);

    const layers: FlagLayers<Self, Described> = {
      Changes: ChangesOfSelf,
      layer: (options) =>
        inDatabase(options).pipe(
          Effect.map(({ changes, reader }) =>
            Context.make(Reader, reader).pipe(
              Context.add(ChangesOfSelf, changes)
            )
          ),
          Layer.effectContext
        ),
      layerTest: (values) => Layer.succeed(Reader, fixedReader(values)),
    };

    return Object.assign(Reader, layers);
  };
