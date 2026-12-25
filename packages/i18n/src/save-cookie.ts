import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpClient from "effect/http/HttpClient";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";

/**
 * Remembers a choice of the visitor, so that the server renders the next page with it. A choice
 * that cannot be saved stays until the next page load.
 *
 * `SaveCookie.layer("/preferences")` sends each choice as JSON with `name` and `value` to that
 * address. The server must answer with the cookie.
 */
export class SaveCookie extends Command.Service<SaveCookie>()(
  "i18n/SaveCookie",
  {
    args: { name: Schema.String, value: Schema.String },
    group: ["name"],
    mode: "queue",
  }
) {
  static readonly layer = (address: string) =>
    this.toLayer(
      Effect.map(
        HttpClient.HttpClient,
        (client) => (cookie) =>
          client.post(address, { body: HttpBody.jsonUnsafe(cookie) }).pipe(
            Effect.provideService(FetchHttpClient.RequestInit, {
              keepalive: true,
            }),
            Effect.ignore
          )
      )
    );
}
