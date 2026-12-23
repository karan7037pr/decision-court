import type { ComponentProps } from "react";

const styles = {
  primary: "bg-brass text-walnut hover:bg-[#f0ca7c] font-semibold",
  quiet: "bg-mahogany text-linen hover:bg-rail",
};

type Look = keyof typeof styles;

/** The button style, for links that should look like buttons. */
export const buttonClass = (look: Look = "quiet") =>
  `inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-4 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles[look]}`;

export function Button({ look = "quiet", className = "", ...props }: ComponentProps<"button"> & { look?: Look }) {
  return (
    <button type="button" className={`${buttonClass(look)} ${className}`} {...props} />
  );
}
