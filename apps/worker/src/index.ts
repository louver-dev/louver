import * as HttpRouter from "effect/http/HttpRouter";

import type {
  Bindings,
  DurableObjects,
  DurableObjectState,
} from "./cloudflare.ts";
import { installation } from "./installation.ts";

const startApp = ({ storage }: DurableObjectState, bindings: Bindings) =>
  HttpRouter.toWebHandler(installation(storage, bindings), {
    disableLogger: true,
  });

/** The Durable Object that holds the data of an installation and answers all requests. */
export class Louver {
  #app: ReturnType<typeof startApp> | undefined;

  constructor(state: DurableObjectState, bindings: Bindings) {
    void state.blockConcurrencyWhile(() => {
      this.#app = startApp(state, bindings);

      return this.#app.ready();
    });
  }

  fetch(request: Request) {
    return this.#app?.handler(request);
  }
}

const worker = {
  fetch: (request: Request, { LOUVER }: { readonly LOUVER: DurableObjects }) =>
    LOUVER.getByName("louver").fetch(request),
};

export default worker;
