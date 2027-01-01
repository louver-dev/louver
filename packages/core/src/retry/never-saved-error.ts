/** `save` returned `false` again and again. */
export class NeverSavedError extends Error {
  override readonly name = "NeverSavedError";

  /** Names the likely reasons. */
  constructor() {
    super(
      "`save` returned false again and again. Likely reasons: the condition in `save` is wrong, because the stored version has to be `next.version - 1`; `load` reads a copy of the database that is behind; `save` stores the flags but returns false; or other processes change the flags all the time"
    );
  }
}
