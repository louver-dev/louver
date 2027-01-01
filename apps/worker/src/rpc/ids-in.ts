import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const id = Schema.optionalKey(
  Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/u))
);

const decodeIds = Schema.decodeUnknownOption(
  Schema.Struct({
    environmentId: id,
    flagId: id,
    projectId: id,
    purpose: Schema.optionalKey(Schema.Struct({ projectId: id })),
    sdkKeyId: id,
    segmentId: id,
    userId: id,
  })
);

/**
 * Finds what a call is about, for the log.
 *
 * @param payload - The payload of the call.
 * @returns The ids of the project, environment, flag, segment, SDK key and user in it, and nothing else.
 */
export const idsIn = (payload: Parameters<typeof decodeIds>[0]) =>
  decodeIds(payload).pipe(
    Option.map(({ purpose, ...ids }) => ({ ...purpose, ...ids })),
    Option.getOrElse(() => ({}))
  );
