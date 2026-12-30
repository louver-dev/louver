/** What a flag serves that only turns something on and off, if nobody chose variants for it. */
export const onAndOff = {
  defaultVariants: { off: "off", on: "on" },
  variants: [
    { id: "on", value: true },
    { id: "off", value: false },
  ],
} as const;
