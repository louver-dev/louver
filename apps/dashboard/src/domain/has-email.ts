const email =
  /(?<![\p{L}\p{M}\p{N}+._%*-])[\p{L}\p{N}_][\p{L}\p{M}\p{N}+._-]*@(?:[\p{L}\p{M}\p{N}-]+\.)+\p{L}{2,}/u;

/** Whether a person wrote an email somewhere in a text. A part of an address, such as `@example.com` or `+test@example.com`, is none. */
export const hasEmail = (text: string) => email.test(text);
