import type { SavedFlags } from "#core/saved/flags.ts";

/** A viewer only reads. An editor changes flags and segments. An admin can do everything. */
export type Role = "admin" | "editor" | "viewer";

/** A person of your app. Your app decides the role, and Louver checks it before each change. */
export interface Person {
  /** The id of the person in your app. Use no name and no email address, because it stays in your history. */
  readonly id: string;
  readonly role: Role;
}

/** A person as an app passed it. In JavaScript, each part can be missing. */
export type GivenPerson = {
  readonly [Part in keyof Person]: Person[Part] | undefined;
};

/**
 * Keeps the id and the role that a person has now, because an app can change its own object before a change is made.
 *
 * @param person - What the app passed.
 * @returns The id and the role. `apply` checks them.
 */
export const takePerson = (person: GivenPerson | undefined) =>
  ({ id: person?.id, role: person?.role }) satisfies GivenPerson;

/** Who changed what, and when. Write it to a table of your app if you want a history. Apart from `by`, it contains no keys of users. */
export interface ChangeRecord {
  /** The id of the person. */
  readonly by: string;
  readonly at: Date;
  readonly changed: readonly {
    readonly what: "flag" | "sdkKey" | "segment";
    /** The key of the flag or the segment, or the id of the SDK key. */
    readonly key: string;
    readonly how: "added" | "changed" | "deleted";
  }[];
}

/** One step from the saved flags to the next ones. It can run again on newer flags, so it has no database, no clock and no random numbers. */
export interface Step {
  /** The lowest role that may do it. */
  readonly needs: Exclude<Role, "viewer">;
  readonly next: (saved: SavedFlags) => SavedFlags;
}
