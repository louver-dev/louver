import { Mails } from "@louver/auth/mails";
import { DurableObject } from "cloudflare:workers";
import type * as Cause from "effect/Cause";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Option from "effect/Option";

import type { Bindings } from "./env.ts";
import { requestIdHeader } from "./http/request-log.ts";
import { Installation } from "./installation.ts";
import { logLayer } from "./log.ts";
import { servicesLayer } from "./services.ts";

const cannotStart = "Louver cannot start";

const stopped =
  "Louver stopped before it could answer. The lines around this one say why. If they say SQLITE_FULL, the disk is full: make room, and try again";

const sendMails = Effect.flatMap(Mails, ({ sendDue }) => sendDue);

const startApp = ({ storage }: DurableObjectState, bindings: Bindings) => {
  const logging = logLayer(bindings);
  const services = servicesLayer(storage, bindings);

  const app = Installation.pipe(
    Layer.provideMerge(services),
    Layer.tapCause((cause) => Effect.logFatal(cannotStart, cause)),
    Layer.catchCause(() =>
      Layer.effectDiscard(Effect.die(new Error(cannotStart)))
    ),
    Layer.provideMerge(logging)
  );

  const memoMap = Layer.makeMemoMapUnsafe();

  const { handler, ready } = HttpRouter.toWebHandler(app, {
    disableLogger: true,
    memoMap,
  });

  const { runPromise } = services.pipe(Layer.provideMerge(logging), (layer) =>
    ManagedRuntime.make(layer, { memoMap })
  );

  return { handler, ready, sendMails: () => runPromise(sendMails) };
};

/** The Durable Object that holds the data of an installation and answers all requests. */
export class Louver extends DurableObject<Bindings> {
  #app = Option.none<ReturnType<typeof startApp>>();

  constructor(state: DurableObjectState, bindings: Bindings) {
    super(state, bindings);

    void state.blockConcurrencyWhile(() => {
      const app = startApp(state, bindings);

      this.#app = Option.some(app);

      return app.ready();
    });
  }

  override alarm() {
    return Option.getOrThrow(this.#app).sendMails();
  }

  override fetch(request: Request) {
    return Option.getOrThrow(this.#app).handler(request);
  }
}

const answerInPlace = Effect.fnUntraced(function* (
  { headers, method }: Request,
  cause: Cause.Cause<never>
) {
  const requestId = headers.get(requestIdHeader) ?? "";
  const status = HttpStatus.fromLiteral("InternalServerError");

  yield* Effect.logError(stopped, cause).pipe(
    Effect.annotateLogs({ method, requestId, status })
  );

  return new Response("Internal Server Error", {
    headers: { [requestIdHeader]: requestId },
    status,
  });
});

const { runPromise } = ManagedRuntime.make(Layer.empty);

const worker: ExportedHandler<
  Bindings & { readonly LOUVER: DurableObjectNamespace }
> = {
  fetch: (incoming, bindings) => {
    const request = new Request(incoming);

    request.headers.set(requestIdHeader, SecureRandom.uuidV7Unsafe());

    return Effect.promise(() =>
      bindings.LOUVER.getByName("louver").fetch(request)
    ).pipe(
      Effect.catchCause((cause) => {
        const logging = ManagedRuntime.make(logLayer(bindings));

        return Effect.promise(() =>
          logging.runPromise(answerInPlace(request, cause))
        );
      }),
      runPromise
    );
  },
};

export default worker;
