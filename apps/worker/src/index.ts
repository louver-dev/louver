import { Mails } from "@louver/auth/mails";
import { DurableObject } from "cloudflare:workers";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Option from "effect/Option";

import type { Bindings } from "./env.ts";
import { Installation } from "./installation.ts";
import { servicesLayer } from "./services.ts";

const sendMails = Effect.flatMap(Mails, ({ sendDue }) => sendDue);

const startApp = ({ storage }: DurableObjectState, bindings: Bindings) => {
  const services = servicesLayer(storage, bindings);

  const app = Installation.pipe(
    Layer.provideMerge(services),
    Layer.tapCause((cause) => Effect.logFatal("Louver cannot start", cause))
  );

  const memoMap = Layer.makeMemoMapUnsafe();

  const { handler, ready } = HttpRouter.toWebHandler(app, {
    disableLogger: true,
    memoMap,
  });

  const { runPromise } = ManagedRuntime.make(services, { memoMap });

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

const worker: ExportedHandler<{ readonly LOUVER: DurableObjectNamespace }> = {
  fetch: (request, { LOUVER }) => LOUVER.getByName("louver").fetch(request),
};

export default worker;
