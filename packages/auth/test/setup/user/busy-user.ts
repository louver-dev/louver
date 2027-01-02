import {
  checkout,
  named,
  newId,
  serving,
  testers,
  withMembers,
} from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { Owner, newUser } from "#test/setup/installation.ts";
import type { join } from "#test/setup/installation.ts";
import { turnOn } from "#test/setup/two-factor.ts";

import { connectUser } from "./connected-user.ts";

type Joined = Effect.Success<ReturnType<typeof join>>;

const workIn = Effect.fnUntraced(function* ({ rpc, user }: Joined) {
  const { rpc: askOwner } = yield* Owner;
  const key = yield* newId;
  const { id: projectId } = yield* askOwner("projects.create", named(key));

  yield* askOwner("members.add", {
    projectId,
    role: "admin",
    userId: user.id,
  });

  const { id: environmentId } = yield* rpc("environments.create", {
    ...named("production"),
    projectId,
  });

  const { id: flagId } = yield* rpc("flags.create", {
    ...checkout,
    maintainerId: user.id,
    projectId,
  });

  const { id: segmentId } = yield* rpc("segments.create", {
    ...testers,
    projectId,
  });

  yield* rpc("flags.saveConfig", {
    environmentId,
    flagId,
    projectId,
    config: serving("on"),
    expectedRevision: 0,
  });

  yield* rpc("segments.saveConfig", {
    environmentId,
    projectId,
    segmentId,
    config: withMembers("ada"),
    expectedRevision: 0,
  });

  return projectId;
});

/** A user who has done everything once that Louver stores: they have another name than before, an access token, an assistant, two-factor authentication, a link for a new password, a role, and what they made and saved in a project. */
export const busyUser = Effect.gen(function* () {
  const { createLink } = yield* Owner;
  const person = yield* connectUser();
  const { name } = yield* newUser;

  yield* person.rpc("accessTokens.create", {
    expiresAt: Option.none(),
    limits: { projects: "all", readOnly: false },
    name: named("deploy").name,
  });

  const projectId = yield* workIn(person);

  yield* person.rpc("users.rename", { name });

  yield* turnOn(person);

  yield* createLink(person.user.id);

  return {
    ...person.user,
    name,
    projectId,
    oldName: person.user.name,
    rpc: person.rpc,
  };
});
