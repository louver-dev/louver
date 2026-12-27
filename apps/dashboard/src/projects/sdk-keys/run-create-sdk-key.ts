import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { takeBackUnseen } from "../../session/take-back.ts";
import { reloadSettings } from "../changes/change-problem.ts";
import { RunDeleteSdkKey } from "../changes/sdk-key.ts";

/** Makes an SDK key. The answer has the whole key, which nobody can read again. If the person leaves before that, it deletes the key again. */
export class RunCreateSdkKey extends UiRpc.CommandService<RunCreateSdkKey>()(
  "projects/RunCreateSdkKey",
  {
    client: LouverClient,
    group: ManagementRpcs,
    tag: "sdkKeys.create",
  }
) {
  static readonly live = this.toLayer(
    Effect.gen(function* () {
      const create = yield* RunCreateSdkKey;
      const remove = yield* RunDeleteSdkKey;

      return (args) =>
        takeBackUnseen(create(args), ({ key: { id, name } }) => ({
          name,
          takeBack: remove({
            environmentId: args.environmentId,
            projectId: args.projectId,
            sdkKeyId: id,
          }),
          thing: "sdkKey",
        }));
    })
  ).pipe(
    Layer.provide([
      changeLayer(this, reloadSettings),
      changeLayer(RunDeleteSdkKey, reloadSettings),
    ])
  );
}
