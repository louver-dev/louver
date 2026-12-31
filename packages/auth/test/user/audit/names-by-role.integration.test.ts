import { assert } from "@effect/vitest";
import { onEachDatabase } from "@louver/server/test-databases";
import {
  checkout,
  named,
  newId,
  outcomeOf,
  serving,
  testers,
  withMembers,
} from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

import { Owner, invite, join } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

const createWork = Effect.gen(function* () {
  const { rpc: askOwner, user: owner } = yield* Owner;
  const { user: maintainer } = yield* invite();
  const author = yield* join();
  const viewer = yield* join();
  const projectKey = yield* newId;

  const { id: projectId } = yield* askOwner(
    "projects.create",
    named(projectKey)
  );

  const { id: environmentId } = yield* askOwner("environments.create", {
    ...named("production"),
    projectId,
  });

  yield* Effect.forEach(
    [
      { role: "editor", userId: author.user.id },
      { role: "viewer", userId: viewer.user.id },
      { role: "viewer", userId: maintainer.id },
    ] as const,
    (member) => askOwner("members.set", { ...member, projectId }),
    { concurrency: 1 }
  );

  const flag = yield* author.rpc("flags.create", {
    ...checkout,
    maintainerId: maintainer.id,
    projectId,
  });

  const segment = yield* author.rpc("segments.create", {
    ...testers,
    projectId,
  });

  const inFlag = { environmentId, projectId, flagId: flag.id };
  const inSegment = { environmentId, projectId, segmentId: segment.id };

  yield* author.rpc("flags.saveConfig", {
    ...inFlag,
    config: serving("on"),
    expectedRevision: 0,
  });

  yield* author.rpc("segments.saveConfig", {
    ...inSegment,
    config: withMembers("ada"),
    expectedRevision: 0,
  });

  const questions = ({ rpc }: Pick<typeof author, "rpc">) =>
    ({
      flag: rpc("flags.byKey", { key: flag.key, projectId }),
      flagHistory: rpc("flags.history", inFlag),
      log: rpc("auditLog.ofProject", { projectId, subjects: ["member"] }),
      segment: rpc("segments.byKey", { key: segment.key, projectId }),
      segmentHistory: rpc("segments.history", inSegment),
    }) as const;

  return { askOwner, author, maintainer, owner, questions, viewer };
});

type Work = Effect.Success<typeof createWork>;

const namesFor = Effect.fnUntraced(function* (
  { questions }: Pick<Work, "questions">,
  browser: Work["author"] | Owner["Service"]
) {
  const answers = yield* Effect.all(questions(browser), { concurrency: 1 });
  const { flag, flagHistory, log, segment, segmentHistory } = answers;

  return {
    flag: "people" in flag ? flag.people : [],
    log: Arr.map(log, ({ names }) => Struct.pick(names, ["actor", "user"])),
    revisions: Arr.map(
      [...flagHistory, ...segmentHistory],
      ({ actorName }) => actorName
    ),
    segment: "people" in segment ? segment.people : [],
  };
});

const personOf = ({ id, name }: Work["maintainer"]) => ({ id, name });

onEachDatabase(InstallationWithOwner, (it) => {
  it.effect("whoever sees a project gets the names of the people in it", () =>
    Effect.gen(function* () {
      const work = yield* createWork;
      const ofOwner = yield* Owner;
      const { askOwner, author, maintainer, owner, viewer } = work;

      const seen = yield* Effect.forEach(
        [ofOwner, author, viewer],
        (browser) => namesFor(work, browser),
        { concurrency: 1 }
      );

      assert.deepStrictEqual<unknown>(
        seen,
        Arr.replicate(
          {
            flag: [personOf(maintainer), personOf(author.user)],
            log: Arr.map([maintainer, viewer.user, author.user], (user) => ({
              actor: owner.name,
              user: user.name,
            })),
            revisions: [author.user.name, author.user.name],
            segment: [personOf(author.user)],
          },
          3
        )
      );

      yield* askOwner("users.remove", { userId: author.user.id });

      const { flag, log, revisions, segment } = yield* namesFor(work, viewer);

      assert.deepStrictEqual<unknown>(
        { flag, revisions, segment },
        {
          flag: [personOf(maintainer)],
          revisions: [undefined, undefined],
          segment: [],
        }
      );

      assert.deepStrictEqual<unknown>(
        Arr.map(log, ({ user }) => user),
        [maintainer.name, viewer.user.name, undefined]
      );
    })
  );

  it.effect(
    "a sign-in and a new password have names, also after a removal",
    () =>
      Effect.gen(function* () {
        const { rpc: askOwner } = yield* Owner;
        const { user } = yield* join();
        const { id: userId, name } = user;

        const entries = askOwner("auditLog.ofInstallation", {
          actorIds: [userId],
          subjects: ["signIn", "user"],
        }).pipe(
          Effect.map(
            Arr.map(({ actorName, event, names }) => ({
              actorName,
              names,
              tag: event._tag,
              userName: "userName" in event ? event.userName : undefined,
            }))
          )
        );

        const before = yield* entries;

        yield* askOwner("users.remove", { userId });

        const after = yield* entries;

        const withNames = (names: (typeof before)[number]["names"]) =>
          Arr.map(
            ["user.signedIn", "user.passwordLinkUsed"] as const,
            (tag) => ({ names, tag, actorName: name, userName: name })
          );

        assert.deepStrictEqual(before, withNames({ actor: name, user: name }));

        assert.deepStrictEqual(after, withNames({}));
      })
  );

  it.effect("nobody gets names without a role in the project", () =>
    Effect.gen(function* () {
      const { questions } = yield* createWork;
      const stranger = yield* join();
      const asked = questions(stranger);

      const refused = yield* Effect.all(
        [
          outcomeOf(asked.flag),
          outcomeOf(asked.flagHistory),
          outcomeOf(asked.log),
          outcomeOf(asked.segment),
          outcomeOf(asked.segmentHistory),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        refused,
        Arr.replicate("ProjectNotFound", refused.length)
      );
    })
  );
});
