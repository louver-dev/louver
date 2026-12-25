import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Command from "effect/cli/Command";
import * as Prompt from "effect/cli/Prompt";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { failWith } from "./fail.ts";
import { address, askAndSignIn, onServer } from "./sign-in.ts";

const choose = <Item extends { readonly key: string }>(
  kind: "environment" | "project",
  items: readonly Item[]
) =>
  items.length === 0
    ? failWith(`There is no ${kind} yet. Ask your assistant to create one.`)
    : Prompt.Select({
        message: `Which ${kind}?`,
        choices: Arr.map(items, (item) => ({ title: item.key, value: item })),
      });

const askKind = Prompt.Select({
  message: "Where does the app run?",
  choices: [
    {
      description: "The key is secret",
      title: "On a server",
      value: "server" as const,
    },
    {
      description: "The key is public",
      title: "In a browser",
      value: "client" as const,
    },
  ],
});

const askName = Prompt.String({
  default: "My app",
  message: "The name of the app",
}).pipe(Prompt.map((name) => NameSchema.make(name)));

/** Creates an SDK key, so an app can read the flags of one environment. */
export const sdkKey = Command.make(
  "sdk-key",
  { address },
  onServer(
    Effect.fnUntraced(function* (server) {
      yield* askAndSignIn(server);

      const projects = yield* server.call("projects.list", undefined);

      const { id: projectId } = yield* choose("project", projects);

      const environments = yield* server.call("environments.list", {
        projectId,
      });

      const { id: environmentId } = yield* choose("environment", environments);

      const kind = yield* askKind;

      const { secret } = yield* server
        .call("sdkKeys.create", {
          environmentId,
          kind,
          projectId,
          name: yield* askName,
        })
        .pipe(
          Effect.catchTag("Forbidden", () =>
            failWith("You need the role admin in this project.")
          )
        );

      yield* Console.log(`
Your SDK key: ${Redacted.value(secret)}

Save it, because nobody can read it again.`);
    })
  )
);
