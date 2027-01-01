import * as Tracer from "effect/Tracer";

/** Collects all spans. Provide the `tracer` with `Effect.withTracer`. */
export const recordSpans = () => {
  const spans: Tracer.Span[] = [];

  return {
    spans,
    tracer: Tracer.make({
      span: (options) => {
        const span = new Tracer.NativeSpan(options);

        spans.push(span);

        return span;
      },
    }),
  };
};
