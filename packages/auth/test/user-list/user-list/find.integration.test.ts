import { assert } from "@effect/vitest";
import type { PeopleQuestionSchema } from "@louver/contracts/list/users/people";
import {
  PeoplePageSchema,
  PeoplePurposeSchema,
} from "@louver/contracts/list/users/people";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { onEachDatabase } from "@louver/server/test-databases";
import { checkout, named, newId, outcomeOf } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { Services, connectUser } from "#test/setup/connected-user.ts";
import { Owner, invite, join, openBrowser } from "#test/setup/installation.ts";

const { LogOfInstallation, LogOfProject, Maintainer, NewMember } =
  PeoplePurposeSchema.cases;

type Browser = Pick<Owner["Service"], "rpc">;

const forWholeLog = LogOfInstallation.make({});

const searchFor = (purpose: typeof PeoplePurposeSchema.Type, query = "") => {
  const question: typeof PeopleQuestionSchema.Type = {
    language: "en",
    purpose,
    query,
  };

  return { ...question, rows: 6400 };
};

type User = Effect.Success<ReturnType<typeof invite>>["user"];

const nameOnly = Arr.map(({ id, name }: Pick<User, "id" | "name">) => ({
  id,
  name,
}));

const both = (outcome: string) => [outcome, outcome];

const createTeam = Effect.gen(function* () {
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
    forFlag: Maintainer.make({ projectId }),
    forLog: LogOfProject.make({ projectId }),
    forMembers: NewMember.make({ projectId }),
    projectId,
  };
});

const found = Effect.fnUntraced(function* (
  { rpc }: Browser,
  ...question: Parameters<typeof searchFor>
) {
  const answer = yield* rpc("users.find", searchFor(...question));

  return yield* Schema.is(PeoplePageSchema)(answer)
    ? Effect.succeed(answer.rows)
    : Effect.die("Nobody named a page that is still the same");
});

onEachDatabase(Services, (it) => {
  it.effect("the purpose decides who may ask, for a search and for names", () =>
    Effect.gen(function* () {
      const { browsers, forFlag, forLog, forMembers } = yield* createTeam;
      const signedOut = yield* openBrowser();

      const outcomes = yield* Effect.forEach(
        Rec.toEntries({ ...browsers, signedOut }),
        Effect.fnUntraced(function* ([who, { rpc }]) {
          const asked = yield* Effect.forEach(
            [forWholeLog, forLog, forFlag, forMembers],
            (purpose) =>
              Effect.all(
                [
                  outcomeOf(rpc("users.find", searchFor(purpose))),
                  outcomeOf(
                    rpc("users.names", { ids: ["", "nobody"], purpose })
                  ),
                ],
                { concurrency: 1 }
              ),
            { concurrency: 1 }
          );

          return [who, ...asked];
        }),
        { concurrency: 1 }
      );

      const done = both("Success");
      const refused = both("Forbidden");
      const hidden = both("ProjectNotFound");
      const unknown = both("Unauthorized");

      assert.sameDeepMembers(outcomes, [
        ["owner", done, done, done, done],
        ["admin", refused, done, done, done],
        ["editor", refused, done, done, refused],
        ["viewer", refused, done, done, refused],
        ["stranger", refused, hidden, hidden, hidden],
        ["signedOut", unknown, unknown, unknown, unknown],
      ]);
    })
  );

  it.effect(
    "the purpose decides who is found, and only new members have an email",
    () =>
      Effect.gen(function* () {
        const { browsers, forFlag, forLog, forMembers, projectId } =
          yield* createTeam;

        const { admin, editor, owner, stranger, viewer } = browsers;
        const { user: secondOwner } = yield* invite("owner");
        const { user: invited } = yield* invite();

        yield* editor.rpc("flags.create", { ...checkout, projectId });

        yield* owner.rpc("members.remove", {
          projectId,
          userId: editor.user.id,
        });

        const inside = [owner.user, admin.user, viewer.user, secondOwner];
        const outside = [editor.user, stranger.user, invited];
        const everybody = [...inside, ...outside];
        const ids = Arr.map(everybody, ({ id }) => id);

        const inTeam = Effect.fnUntraced(function* (
          purpose: typeof PeoplePurposeSchema.Type
        ) {
          const all = yield* found(owner, purpose);
          const names = yield* owner.rpc("users.names", { ids, purpose });
          const team = Arr.filter(all, ({ id }) => Arr.contains(ids, id));

          assert.sameDeepMembers([...names], nameOnly(team));

          return team;
        });

        const inWholeLog = yield* inTeam(forWholeLog);
        const inLog = yield* inTeam(forLog);
        const maintainers = yield* inTeam(forFlag);
        const newMembers = yield* inTeam(forMembers);

        assert.sameDeepMembers(inWholeLog, nameOnly(everybody));

        assert.sameDeepMembers(inLog, nameOnly([...inside, editor.user]));

        assert.sameDeepMembers(maintainers, nameOnly(inside));

        assert.sameDeepMembers(
          newMembers,
          Arr.map(outside, Struct.pick(["email", "id", "name"]))
        );
      })
  );

  it.effect("a search looks at an email only if the answer has it", () =>
    Effect.gen(function* () {
      const { browsers, forFlag, forLog, forMembers } = yield* createTeam;
      const { owner, stranger, viewer } = browsers;

      const counts = yield* Effect.forEach(
        [
          [forWholeLog, viewer.user.email],
          [forLog, viewer.user.email],
          [forFlag, viewer.user.email],
          [forMembers, stranger.user.email],
          [forWholeLog, viewer.user.name],
          [forLog, viewer.user.name],
          [forFlag, viewer.user.name],
          [forMembers, stranger.user.name],
        ] as const,
        ([purpose, query]) =>
          Effect.map(found(owner, purpose, query), ({ length }) => length),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(counts, [0, 0, 0, 1, 1, 1, 1, 1]);
    })
  );

  it.effect("an answer stays the same until something in it changes", () =>
    Effect.gen(function* () {
      const { browsers, forMembers, projectId } = yield* createTeam;
      const { admin, stranger } = browsers;
      const question = searchFor(forMembers, stranger.user.email);
      const page = yield* admin.rpc("users.find", question);

      const again = admin.rpc("users.find", {
        ...question,
        known: "digest" in page ? page.digest : "",
      });

      const before = yield* again;

      yield* admin.rpc("members.add", {
        projectId,
        role: "viewer",
        userId: stranger.user.id,
      });

      const after = yield* again;

      assert.deepStrictEqual([before._tag, after._tag], ["Same", "Page"]);
    })
  );

  it.effect("no access token and no assistant finds people or names", () =>
    Effect.gen(function* () {
      const { rpc, token: ofAssistant } = yield* connectUser();

      const { secret } = yield* rpc("accessTokens.create", {
        expiresAt: Option.none(),
        limits: noLimits,
        name: NameSchema.make("A script"),
      });

      const outcomes = yield* Effect.forEach(
        [secret, ofAssistant],
        Effect.fnUntraced(function* (token) {
          const client = yield* openBrowser({
            authorization: `Bearer ${Redacted.value(token)}`,
          });

          return [
            yield* outcomeOf(client.rpc("users.find", searchFor(forWholeLog))),
            yield* outcomeOf(
              client.rpc("users.names", { ids: [], purpose: forWholeLog })
            ),
          ];
        }),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        outcomes,
        Arr.replicate(["Unauthorized", "Unauthorized"], 2)
      );
    })
  );
});
