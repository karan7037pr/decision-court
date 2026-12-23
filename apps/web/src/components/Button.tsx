import type { ComponentProps } from "react";

const styles = {
  primary: "bg-brass text-walnut hover:bg-[#f0ca7c] font-semibold",
  quiet: "bg-mahogany text-linen hover:bg-rail",
};

export function Button({ look = "quiet", className = "", ...props }: ComponentProps<"button"> & { look?: keyof typeof styles }) {
  return (
    <button
      type="button"
      className={`min-h-11 cursor-pointer rounded-lg px-4 py-2 text-sm transition-colors ${styles[look]} ${className}`}
      {...props}
    />
  );
}
