import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as References from "effect/References";
import { log } from "evlog";
import { initLoggerLayer, loggerLayer } from "evlog/effect";
import { enricherPlugin, getRedactConfig, redactEvent } from "evlog/toolkit";

import type { Bindings } from "./env.ts";
import { cleanEvent, shortErrorIn } from "./log/clean-event.ts";

const methods = {
  All: "trace",
  Debug: "debug",
  Error: "error",
  Fatal: "fatal",
  Info: "info",
  None: "trace",
  Trace: "trace",
  Warn: "warn",
} as const;

const errorsIn = (cause: Cause.Cause<unknown>) => {
  const thrown = Arr.flatMap(cause.reasons, (reason) => {
    if (Cause.isInterruptReason(reason)) {
      return [];
    }

    return [Cause.isDieReason(reason) ? reason.defect : reason.error];
  });

  return Arr.flatMap(thrown, (one) =>
    Predicate.isError(one) ? [one] : Cause.prettyErrors(Cause.fail(one))
  );
};

const errorField = Arr.match({
  onEmpty: () => ({}),
  onNonEmpty: ([first, ...others]: Arr.NonEmptyReadonlyArray<Error>) =>
    shortErrorIn({
      error: {
        cause: [first.cause, ...others],
        code: Option.liftPredicate(first, Predicate.hasProperty("code")).pipe(
          Option.map(({ code }) => code),
          Option.getOrUndefined
        ),
        message: first.message,
        name: first.name,
        stack: first.stack,
      },
    }),
});

const outsideRequests = Logger.make(({ cause, fiber, logLevel, message }) => {
  const parts = Arr.ensure(message);
  const errors = Arr.filter(parts, (part) => Predicate.isError(part));
  const texts = Arr.filter(parts, (part) => !Predicate.isError(part));

  log[methods[logLevel]]({
    ...fiber.getRef(References.CurrentLogAnnotations),
    ...errorField([...errorsIn(cause), ...errors]),
    message: Arr.join(Arr.map(texts, String), " "),
  });
});

const cleaner = enricherPlugin("louver", ({ event }) => {
  const redact = getRedactConfig();
  const fields = cleanEvent(event);

  Object.assign(
    event,
    redact === undefined ? fields : redactEvent(fields, redact)
  );
});

/** Writes one line of JSON for each request, except for health checks that succeed, and one for each other message. In development, the log is in color. */
export const logLayer = ({ APP_ENV }: Bindings) => {
  const isDevelopment = APP_ENV === "development";

  return Layer.merge(
    initLoggerLayer({
      env: {
        environment: Predicate.isString(APP_ENV) ? APP_ENV : "unknown",
        service: "louver",
      },
      plugins: [cleaner],
      pretty: isDevelopment,
      redact: !isDevelopment,
    }),
    loggerLayer().pipe(Layer.provide(Logger.layer([outsideRequests])))
  );
};
