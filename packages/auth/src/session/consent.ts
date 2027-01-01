import { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

export const consentPath = "/oauth2/consent";

const Accepted = Schema.Struct({ accept: Schema.Literal(true) });

const Answer = Schema.Struct({
  ...Accepted.fields,
  limits: AccessLimitsSchema,
  oauth_query: Schema.String,
});

const isAccepted = Schema.is(Accepted);
const isAnswer = Schema.is(Answer);

/** Whether the user lets an assistant act for them without saying what it can do. */
export const lacksLimits = ({ body }: { readonly body?: unknown }) =>
  isAccepted(body) && !isAnswer(body);

/** The query of a request, as Better Auth must see it. It asks the user for each connection, because they choose for each one what the assistant can do. An answer does not renew the session, because Better Auth would then ask again. */
export const queryFor = (path: string, search: string) => {
  const query = new URLSearchParams(search);

  if (path === consentPath) {
    query.set("disableRefresh", "true");
  }

  if (path === "/oauth2/authorize") {
    const wanted = Str.split(query.get("prompt") ?? "", " ");
    const signsIn = Arr.contains(wanted, "login");

    query.set("prompt", signsIn ? "login consent" : "consent");
  }

  return query.toString();
};

/** The code in the address to which Better Auth sends the browser. There is none if the assistant did not get access. */
export const codeIn = (address: string) =>
  Option.fromNullishOr(
    new URLSearchParams(Str.split(address, "?")[1]).get("code")
  );

/** A request in which a user let an assistant act for them, after Better Auth answered it. */
export const Agreed = Schema.Struct({
  body: Answer,
  context: Schema.Struct({
    returned: Schema.Struct({ url: Schema.String }),
    session: Schema.Struct({
      session: Schema.Struct({ token: Schema.String }),
      user: Schema.Struct({ id: UserIdSchema }),
    }),
  }),
  path: Schema.Literal(consentPath),
});
