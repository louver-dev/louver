import type { APIError } from "better-auth/api";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";

/** The transaction in which one call of Better Auth saves everything. */
export interface CallTransaction {
  /** What the transaction adds to the context of an effect. It waits for a transaction that opens right now, and is empty if nothing opened one. */
  readonly joined: Effect.Effect<Context.Context<never>>;
  /** Like `joined`, but opens the transaction first if the call needs it for these queries. Without a `table`, they are a transaction of Better Auth. */
  readonly join: (queries: {
    readonly isWrite: boolean;
    readonly table?: string;
  }) => Effect.Effect<Context.Context<never>, APIError>;
  /** Commits if `isSaved` is `true`, and rolls back otherwise. */
  readonly end: (isSaved: boolean) => Effect.Effect<void, APIError>;
  /** Whether it also commits what a refused call wrote, such as the count of wrong codes. */
  readonly savesRefused: boolean;
}

/** Each write is saved on its own. */
export const noTransaction: CallTransaction = {
  end: () => Effect.void,
  join: () => Effect.succeed(Context.empty()),
  joined: Effect.succeed(Context.empty()),
  savesRefused: false,
};

/** The call of Better Auth that runs now. A call inside another one belongs to the outer one. */
export class OuterCall extends Context.Service<
  OuterCall,
  {
    /** Ends with the call. */
    readonly scope: Scope.Scope;
    readonly transaction: Ref.Ref<CallTransaction>;
  }
>()("@louver/auth/session/outer-call/OuterCall") {}

const startCall = Effect.all(
  { scope: Effect.scope, transaction: Ref.make(noTransaction) },
  { concurrency: 1 }
);

/** Starts a call of Better Auth, if the effect is not inside one. */
export const inCall = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provideServiceEffect(
      OuterCall,
      Effect.flatMap(
        Effect.serviceOption(OuterCall),
        Option.match({ onNone: () => startCall, onSome: Effect.succeed })
      )
    ),
    Effect.scoped
  );

const addTransaction =
  (
    select: (
      transaction: CallTransaction
    ) => ReturnType<CallTransaction["join"]>
  ) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    OuterCall.pipe(
      Effect.flatMap(({ transaction }) => Ref.get(transaction)),
      Effect.flatMap(select),
      Effect.flatMap((added) =>
        Effect.updateContext(effect, (own: Context.Context<R>) =>
          Context.merge(added, own)
        )
      )
    );

/** Runs queries in the transaction of the call, and opens it first if the call needs it for them. */
export const inTransaction = (
  ...queries: Parameters<CallTransaction["join"]>
) => addTransaction(({ join }) => join(...queries));

/** Runs an effect in the transaction of the call, if that is open. */
export const inOpenTransaction = addTransaction(({ joined }) => joined);
