import { DurableObject } from "cloudflare:workers";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Option from "effect/Option";

import type { Bindings } from "./env.ts";
import { installation } from "./installation.ts";

const startApp = ({ storage }: DurableObjectState, bindings: Bindings) =>
  HttpRouter.toWebHandler(installation(storage, bindings), {
    disableLogger: true,
  });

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

  override fetch(request: Request) {
    return Option.getOrThrow(this.#app).handler(request);
  }
}

const worker: ExportedHandler<{ readonly LOUVER: DurableObjectNamespace }> = {
  fetch: (request, { LOUVER }) => LOUVER.getByName("louver").fetch(request),
};

export default worker;
