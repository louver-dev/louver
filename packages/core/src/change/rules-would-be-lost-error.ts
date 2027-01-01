/** `turnOn` or `serve` would delete rules that only `changeFlag` can make, or rules and exceptions for another value. Louver saved nothing. Use `changeFlag` to keep them, or `replace: true` to delete them. */
export class RulesWouldBeLostError extends Error {
  override readonly name = "RulesWouldBeLostError";
  /** The key of the flag. */
  readonly key: string;

  constructor(key: string) {
    super(
      `The flag "${key}" has rules or exceptions that this call would delete. Use \`changeFlag\` to keep them, or \`replace: true\` to delete them`
    );

    this.key = key;
  }
}
