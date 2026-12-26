import { NewNameSchema } from "@louver/contracts/new-text";
import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import type { SdkKeys } from "@louver/server/sdk-keys";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const decodeName = Schema.decodeEffect(NewNameSchema);

/**
 * Creates SDK keys for one environment.
 *
 * @param sdkKeys - The service that stores the keys.
 * @param environment - Finds the environment of the keys.
 * @returns A function that creates one key and returns its secret.
 */
export const sdkKeysIn = (
  sdkKeys: SdkKeys["Service"],
  environment: Effect.Effect<typeof EnvironmentRefSchema.Type>
) =>
  Effect.fn("createSdkKey")(
    function* (kind: "client" | "server", name: string = kind) {
      const { secret } = yield* sdkKeys.create({
        ...(yield* environment),
        kind,
        name: yield* decodeName(name),
      });

      return secret;
    },
    Effect.catchTag("EnvironmentNotFound", Effect.die)
  );
