const scoreFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 20,
  useGrouping: false,
});

export function formatScore(
  value: number | string | null | undefined,
  missing = "—",
): string {
  const decimal =
    typeof value === "string" ? value.trim().replace(",", ".") : value;
  if (decimal == null || decimal === "") return missing;
  if (
    typeof decimal === "string" &&
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(decimal)
  )
    return missing;
  const score = Number(decimal);
  return Number.isFinite(score)
    ? scoreFormat.format(score === 0 ? 0 : score)
    : missing;
}
