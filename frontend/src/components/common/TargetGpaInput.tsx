import type { ComponentProps } from "react";
import { formatTargetGpaInput } from "../../utils/profileValidation";

export function commitTargetGpaInput(input: HTMLInputElement) {
  const value = formatTargetGpaInput(input.value);
  input.value = value;
  return value;
}

export function TargetGpaInput({
  defaultValue,
  ...props
}: Omit<
  ComponentProps<"input">,
  "type" | "inputMode" | "defaultValue" | "onBlur" | "value"
> & {
  defaultValue?: string | number;
}) {
  return (
    <input
      {...props}
      type="text"
      inputMode="decimal"
      defaultValue={formatTargetGpaInput(defaultValue)}
      onBlur={({ currentTarget }) => commitTargetGpaInput(currentTarget)}
    />
  );
}
