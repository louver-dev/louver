import * as Arr from "effect/Array";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import type { WideEvent } from "evlog";

const mostCauses = 8;
const mostFrames = 5;

const placesOfCauses = [
  "cause",
  "reasons",
  "error",
  "defect",
  "reason",
  "errors",
];

const frame = /^\s*at (?!\[)/u;
const unknownAddress = HttpStatus.fromLiteral("NotFound");
const firstFailure = HttpStatus.fromLiteral("BadRequest");
const firstError = HttpStatus.fromLiteral("InternalServerError");

const LoggedError = Schema.Struct({
  cause: Schema.optionalKey(Schema.Unknown),
  code: Schema.optionalKey(Schema.Unknown),
  message: Schema.String,
  name: Schema.String,
  stack: Schema.optional(Schema.String),
  suppressed: Schema.optionalKey(Schema.Unknown),
});

const LoggedCause = Schema.Struct({
  code: Schema.optionalKey(Schema.Unknown),
  message: Schema.String,
  name: Schema.optionalKey(Schema.Unknown),
});

const isLoggedError = Schema.is(LoggedError);

const isLoggedCause = Schema.is(LoggedCause);

const isRefusedCall = Schema.is(
  Schema.Struct({
    failure: Schema.String.check(
      Schema.makeFilter((name) => name !== "Unauthorized")
    ),
  })
);

const startOf = (stack: string) => {
  const [message, frames] = Arr.span(
    Str.split(stack, "\n"),
    (line) => !frame.test(line)
  );

  return Arr.join([...message, ...Arr.take(frames, mostFrames)], "\n");
};

const named = ({ code, message, name }: typeof LoggedCause.Type) =>
  Record.getSomes({
    code: Option.liftPredicate(
      code,
      Predicate.or(Predicate.isNumber, Predicate.isString)
    ),
    message: Option.some(message),
    name: Option.some(Predicate.isString(name) ? name : "Error"),
  });

const causesIn = (
  value: (typeof LoggedError.Type)["cause"],
  depth = mostCauses
): readonly ReturnType<typeof named>[] => {
  if (Arr.isArray(value)) {
    return Arr.flatMap(value, (one) => causesIn(one, depth));
  }

  if (Predicate.isString(value)) {
    return [named({ message: value })];
  }

  if (!Predicate.isReadonlyObject(value) || depth === 0) {
    return [];
  }

  return [
    ...(isLoggedCause(value) ? [named(value)] : []),
    ...Arr.flatMap(placesOfCauses, (place) =>
      causesIn(value[place], depth - 1)
    ),
  ];
};

const shorten = (error: typeof LoggedError.Type) => {
  const { cause, message, name, stack, suppressed } = error;

  return {
    ...named(error),
    causes: Arr.dedupe(causesIn([cause, suppressed])),
    message,
    name,
    stack: startOf(stack ?? `${name}: ${message}`),
  };
};

const levelOf = ({ level, rpcs, status }: WideEvent) => {
  if (Predicate.isNumber(status) && status >= firstError) {
    return "error";
  }

  if (
    Predicate.isNumber(status) &&
    status >= firstFailure &&
    status !== unknownAddress
  ) {
    return "warn";
  }

  return level === "info" &&
    Arr.isArray(rpcs) &&
    Arr.some(rpcs, (call) => isRefusedCall(call))
    ? "warn"
    : level;
};

/**
 * Shortens the error of a log entry, if it has one.
 *
 * @param fields - The fields of the entry.
 * @returns The error with its name, message and code, the start of its stack, and the name, message and code of its causes.
 */
export const shortErrorIn = ({
  error,
}: Record.ReadonlyRecord<string, unknown>) =>
  isLoggedError(error) ? { error: shorten(error) } : {};

/**
 * Cleans the log entry of a request.
 *
 * @param event - The entry.
 * @returns The fields to replace. The level is `warn` if Louver refused the request, and `error` if Louver failed.
 */
export const cleanEvent = (event: WideEvent) => ({
  ...shortErrorIn(event),
  level: levelOf(event),
});
