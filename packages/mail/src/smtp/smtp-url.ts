import * as Fn from "effect/Function";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const usualOf = Match.type<string>().pipe(
  Match.when("smtp:", () => ({ port: 587, security: "starttls" as const })),
  Match.when("smtp:?tls=off", () => ({ port: 587, security: "none" as const })),
  Match.when("smtps:", () => ({ port: 465, security: "tls" as const })),
  Match.option
);

const decodePart = Schema.decodeOption(Schema.StringFromUriComponent);

const asWebAddress = (address: string) =>
  Option.fromNullOr(URL.parse(Str.replace(/^smtps?:/u, "https:")(address)));

const serverIn = (address: string) =>
  Option.gen(function* () {
    const url = yield* Option.fromNullOr(URL.parse(address));
    const { hash, hostname, pathname, port, protocol, search } = url;
    const { hostname: host } = yield* asWebAddress(url.href);
    const usual = yield* usualOf(`${protocol}${search}`);
    const password = yield* decodePart(url.password);
    const user = yield* decodePart(url.username);

    yield* Option.liftPredicate(
      `${pathname}${hash}`,
      (rest) => hostname !== "" && /^\/?$/u.test(rest)
    );

    yield* Option.liftPredicate(
      user,
      (name) => (name === "") === (password === "")
    );

    return {
      ...usual,
      host,
      signIn: user === "" ? Option.none() : Option.some({ password, user }),
      ...(port !== "" && { port: Number(port) }),
    };
  });

/** A mail server, and how to connect to it. */
export type SmtpServer = Option.Option.Value<ReturnType<typeof serverIn>>;

/**
 * The address of a mail server with the name and the password for it. `smtps://` encrypts the connection
 * from the start, and `smtp://` with STARTTLS. Only `smtp://` with `?tls=off` does not encrypt it.
 */
export const SmtpUrlSchema = Schema.Redacted(Schema.String).check(
  Schema.makeFilter(Fn.flow(Redacted.value<string>, serverIn, Option.isSome), {
    expected:
      "an address such as smtps://name:password@smtp.example.com:465, with neither or both of name and password",
  })
);

export const smtpServerOf = (address: typeof SmtpUrlSchema.Type) =>
  address.pipe(Redacted.value, serverIn, Option.getOrThrow);
