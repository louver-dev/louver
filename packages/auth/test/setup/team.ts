import type { ProjectId } from "@louver/contracts/id";
import { named, newId } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";

import { Owner, join } from "./installation.ts";

/** A project with somebody in each role, and a stranger who has one only in another project. */
export const createTeam = Effect.gen(function* () {
  const owner = yield* Owner;
  const admin = yield* join();
  const editor = yield* join();
  const viewer = yield* join();
  const stranger = yield* join();
  const key = yield* newId;
  const otherKey = yield* newId;

  const { id: projectId } = yield* owner.rpc("projects.create", named(key));

  const { id: otherProjectId } = yield* owner.rpc(
    "projects.create",
    named(otherKey)
  );

  yield* Effect.forEach(
    [
      { projectId, role: "admin", userId: admin.user.id },
      { projectId, role: "editor", userId: editor.user.id },
      { projectId, role: "viewer", userId: viewer.user.id },
      {
        projectId: otherProjectId,
        role: "admin",
        userId: stranger.user.id,
      },
    ] as const,
    (member) => owner.rpc("members.add", member),
    { concurrency: 1 }
  );

  return {
    browsers: { admin, editor, owner, stranger, viewer },
    otherProjectId,
    projectId,
  };
});

/** The ids of the members of a project, also of members without an account. The first 50 people are enough for a test. */
export const memberIdsIn = Effect.fnUntraced(function* (projectId: ProjectId) {
  const { rpc } = yield* Owner;

  const answer = yield* rpc("users.ofProject", {
    projectId,
    language: "en",
    query: "",
    rows: 50,
  });

  return yield* Predicate.isTagged(answer, "Page")
    ? Effect.succeed(
        Arr.flatMap(answer.rows, ({ id, role }) =>
          Option.isSome(role) ? [id] : []
        )
      )
    : Effect.die("Nobody named a page that is still the same");
});
