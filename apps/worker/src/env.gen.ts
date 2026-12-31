/**
 * Generated from .env.schema by Varlock for Effect 4. Do not edit by hand.
 */
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as Redacted from "effect/Redacted"
import * as Schema from "effect/Schema"
import * as SchemaIssue from "effect/SchemaIssue"

function redactErrors<A>(config: Config.Config<A>, key: string): Config.Config<A> {
  return Config.orElse(config, () => {
    const error = new Schema.SchemaError(
      new SchemaIssue.Pointer([key], new SchemaIssue.InvalidValue({ message: "<redacted>" })),
    )
    // Config.fail is typed as Config<unknown> in this Effect release, but never succeeds.
    return Config.fail(error) as Config.Config<never>
  })
}


export const config = Config.all({
  /**
   * `development` prints logs in color. `production` prints one line of JSON for each request.
   */
  "APP_ENV": Config.Literals(["development", "production"], "APP_ENV"),
  /**
   * The address of Louver in the browser, for example `https://flags.example.com`.
   * It starts with `https://`, except on `localhost`, and has no path.
   * Louver rejects requests from pages with a different address.
   */
  "APP_URL": Config.String("APP_URL"),
  /**
   * Signs the session cookies and creates the setup code for the first user.
   * Create one with `openssl rand -base64 32`. A new secret signs out all users.
   */
  "AUTH_SECRET": redactErrors(Config.map(Config.String("AUTH_SECRET"), Redacted.make), "AUTH_SECRET"),
  /**
   * The request header that contains the IP address of the client, for example `x-real-ip`.
   * Your proxy must set it on every request, to one address. Without it, all clients
   * share one limit of three sign-ins in ten seconds.
   */
  "CLIENT_IP_HEADER": Config.option(Config.String("CLIENT_IP_HEADER")),
  /**
   * The address that Louver sends mails from, for example `louver@example.com`.
   * Without it, Louver sends no mails.
   */
  "MAIL_FROM": Config.option(Config.String("MAIL_FROM")),
  /**
   * The number of days after which every personal access token expires, from 1 to 9999.
   * It also applies to the tokens that exist already. Without it, a token can work forever.
   * It does not apply to assistants that sign in with OAuth.
   */
  "MAX_TOKEN_DAYS": Config.option(Config.String("MAX_TOKEN_DAYS")),
  /**
   * The mail server that sends the mails, for example `smtps://name:password@smtp.example.com:465`.
   * `smtps://` encrypts the connection from the start, and `smtp://` with STARTTLS. For a server without
   * encryption, add `?tls=off` to `smtp://`. In the name and the password, write each special character
   * as in a web address, for example `%40` for `@`. On Cloudflare, Louver needs no mail server.
   */
  "SMTP_URL": redactErrors(Config.option(Config.map(Config.String("SMTP_URL"), Redacted.make)), "SMTP_URL"),
})

/** Loads environment values when executed, converting config failures to defects. */
export const generated = config.pipe(Effect.orDie)
