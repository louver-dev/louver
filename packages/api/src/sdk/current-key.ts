import type { AuthenticatedKeySchema } from "@louver/contracts/sdk/key";
import * as Context from "effect/Context";

export class CurrentSdkKey extends Context.Service<
  CurrentSdkKey,
  typeof AuthenticatedKeySchema.Type
>()("@louver/api/sdk/current-key/CurrentSdkKey") {}
