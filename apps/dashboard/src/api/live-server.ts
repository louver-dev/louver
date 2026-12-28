import type {
  LiveFlagsSchema,
  LiveSnapshotSchema,
} from "@louver/contracts/flag/live";
import type {
  ForgottenSchema,
  LivePartSchema,
  LivePartsSchema,
} from "@louver/contracts/flag/live-parts";
import type { ProjectId } from "@louver/contracts/id";
import type * as Effect from "effect/Effect";
import type * as Stream from "effect/Stream";
import type * as UiRpc from "effect/ui/UiRpc";

export type LiveEvent = typeof LiveFlagsSchema.Type;

export type Forgotten = typeof ForgottenSchema.Type;

export type Parts = typeof LivePartsSchema.Type;

/** A part of a project that a page can follow. */
export interface Question {
  readonly part: typeof LivePartSchema.Type;
  readonly projectId: ProjectId;
}

/** The calls of the server that keep a page current, as `LiveRpcs` describes them. */
export interface LiveServer<E> {
  readonly load: (
    question: Question
  ) => Effect.Effect<typeof LiveSnapshotSchema.Type, E | UiRpc.UiRpcError>;
  readonly watch: (project: {
    readonly parts: Parts;
    readonly projectId: ProjectId;
  }) => Stream.Stream<Forgotten | LiveEvent, E | UiRpc.UiRpcError>;
}
