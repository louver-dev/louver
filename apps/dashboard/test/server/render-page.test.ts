import { assert, describe, it } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { lena } from "#test/setup/kiosk.ts";
import { louverRoutes, sessionCookie } from "#test/setup/louver.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { startServer } from "#test/setup/server.ts";

const encodeUser = Schema.encodeEffect(Schema.fromJsonString(UserSchema));

const callOf = HttpServerRequest.schemaBodyJson(
  Schema.Struct({ id: Schema.Finite, tag: Schema.String })
);

const strangeRoutes = (strangeTag: string) =>
  HttpRouter.add(
    "POST",
    "/louver/rpc",
    Effect.gen(function* () {
      const { id, tag } = yield* callOf;
      const value = tag === strangeTag ? '"strange"' : yield* encodeUser(lena);

      return HttpServerResponse.text(
        `{"_tag":"Exit","requestId":${id},"exit":{"_tag":"Success","value":${value}}}\n`
      );
    }).pipe(Effect.orDie)
  );

const logTo = (lines: string[]) =>
  Logger.layer([
    Logger.map(Logger.formatJson, (line) => {
      lines.push(line);
    }),
  ]);

const german = {
  language: "de",
  theme: "dark",
  title: "Diese Seite lädt gerade nicht",
};

const english = {
  language: "en",
  theme: "light",
  title: "This page cannot load",
};

const requestId = "01a2d1c9-3cb4-770d-b81c-2524713784b0";

const read = Effect.fnUntraced(function* (
  routes: Parameters<typeof startServer>[0],
  path: string,
  visitor: { readonly language: string; readonly theme: string }
) {
  const fetchPage = yield* startServer(routes);

  const response = yield* fetchPage(path, {
    cookie: `louver.language=${visitor.language}; louver.theme=${visitor.theme}`,
    "x-request-id": requestId,
  });

  const page = yield* Effect.promise(() => response.text());

  assert.include(page, ` lang="${visitor.language}"`);

  assert.include(page, ` data-theme="${visitor.theme}"`);

  return { page, response };
});

describe("the pages from the server", () => {
  it.effect.each([
    { ...german, strangeTag: "users.current", when: "before the page" },
    { ...english, strangeTag: "projects.page", when: "in the page" },
  ])(
    "say in $language that an error happened $when",
    ({ strangeTag, ...visitor }) =>
      Effect.gen(function* () {
        const lines: string[] = [];

        const { page, response } = yield* read(
          Layer.merge(strangeRoutes(strangeTag), logTo(lines)),
          "/projects/kiosk/flags",
          visitor
        );

        assert.strictEqual(
          response.status,
          HttpStatus.fromLiteral("InternalServerError")
        );

        assert.include(page, `${visitor.title} · Louver`);

        assert.include(page, `>${requestId}</code>`);

        assert.notInclude(page, "SchemaError");

        assert.include(Arr.join(lines, ""), "SchemaError");

        assert.include(
          response.headers.get("content-security-policy"),
          "script-src 'none'"
        );
      })
  );

  it.effect("offer to try again when their data fails", () =>
    Effect.gen(function* () {
      const { page, response } = yield* read(
        HttpRouter.add(
          "POST",
          "/louver/rpc",
          HttpServerResponse.empty({
            status: HttpStatus.fromLiteral("InternalServerError"),
          })
        ),
        "/projects/kiosk/flags",
        english
      );

      assert.strictEqual(
        response.status,
        HttpStatus.fromLiteral("ServiceUnavailable")
      );

      assert.include(page, "Try again");

      assert.include(page, `name="server-error" content="${requestId}"`);
    })
  );

  it.effect("show a flag whose name looks like the mark of an error", () =>
    Effect.gen(function* () {
      const flag = flagOf(1, {
        name: NameSchema.make('A <div data-broken> <p data-state="error">'),
      });

      const { page, response } = yield* read(
        louverRoutes({ flags: [flag], isSignedIn: true }),
        "/projects/kiosk/flags",
        english
      );

      assert.strictEqual(response.status, HttpStatus.fromLiteral("Ok"));

      assert.include(page, "&lt;div data-broken&gt; &lt;p");

      assert.include(page, 'name="server-error" content=""');
    })
  );

  it.effect.each([
    { ...german, title: "Diese Seite gibt es nicht" },
    { ...english, title: "This page does not exist" },
  ])("say in $language that a page does not exist", (visitor) =>
    Effect.gen(function* () {
      const { page, response } = yield* read(
        louverRoutes(),
        "/unknown",
        visitor
      );

      assert.strictEqual(response.status, HttpStatus.fromLiteral("NotFound"));

      assert.include(page, `${visitor.title} · Louver`);
    })
  );

  it.effect("carry a spare page along in every language", () =>
    Effect.gen(function* () {
      const { page } = yield* read(louverRoutes(), "/sign-in", german);

      assert.match(
        page,
        /<template class="broken" lang="de">.*Seite neu laden.*<\/template>/su
      );

      assert.match(
        page,
        /<template class="broken" lang="en">.*Reload page.*<\/template>/su
      );
    })
  );

  it.effect("have each key of a segment once", () =>
    Effect.gen(function* () {
      const segmentKeys = Arr.makeBy(6000, (index) => `person-${index}`);

      const fetchPage = yield* startServer(
        louverRoutes({ ...withNewCheckout, segmentKeys })
      );

      const response = yield* fetchPage("/projects/kiosk/segments/beta", {
        cookie: sessionCookie,
      });

      const page = yield* Effect.promise(() => response.text());

      assert.lengthOf(Str.split(page, '"person-4000"'), 2);
    })
  );

  it.effect("have each person with an exception once", () =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(louverRoutes(withNewCheckout));

      const response = yield* fetchPage(flagPage, { cookie: sessionCookie });

      const page = yield* Effect.promise(() => response.text());

      assert.lengthOf(Str.split(page, '"ann"'), 2);
    })
  );
});
