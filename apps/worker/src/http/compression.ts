import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Headers from "effect/http/Headers";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";
import * as Str from "effect/String";

const isCompressible = (type: string) =>
  /^(?:image\/svg|text\/(?:css|javascript))/u.test(type);

const accepts = (accepted: string, encoding: string) =>
  Arr.some(Str.split(accepted, ","), (offer) => {
    const [name, ...parameters] = Arr.map(Str.split(offer, ";"), (part) =>
      Str.trim(part)
    );

    return (
      name === encoding &&
      !Arr.some(parameters, (parameter) => /^q=0(?:\.0*)?$/u.test(parameter))
    );
  });

/**
 * Compresses scripts, styles and icons with Brotli or gzip, if the browser accepts it. workerd
 * compresses a body itself when the response names the encoding.
 */
export const Compression = HttpRouter.middleware(
  (app) =>
    Effect.gen(function* () {
      const { headers } = yield* HttpServerRequest.HttpServerRequest;
      const response = yield* app;

      const type = Headers.get(response.headers, "content-type").pipe(
        Option.getOrElse(() => "")
      );

      if (!isCompressible(type)) {
        return response;
      }

      const encoding = Fn.pipe(
        Headers.get(headers, "accept-encoding"),
        Option.flatMap((accepted) =>
          Arr.findFirst(["br", "gzip"], (name) =>
            accepts(Str.toLowerCase(accepted), name)
          )
        ),
        Option.match({
          onNone: () => ({}),
          onSome: (name) => ({ "content-encoding": name }),
        })
      );

      return HttpServerResponse.setHeaders(response, {
        ...encoding,
        vary: Arr.join(
          [
            ...Option.toArray(Headers.get(response.headers, "vary")),
            "accept-encoding",
          ],
          ", "
        ),
      });
    }),
  { global: true }
);
