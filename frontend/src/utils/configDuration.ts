const nanosPerSecond = 1_000_000_000n;
const units = [
  { label: "ngày", nanos: 86400n * nanosPerSecond },
  { label: "giờ", nanos: 3600n * nanosPerSecond },
  { label: "phút", nanos: 60n * nanosPerSecond },
  { label: "giây", nanos: nanosPerSecond },
];

const amount = "[0-9]+(?:[.,][0-9]+)?";
const durationText = new RegExp(
  "^" +
    units.map(({ label }) => `(?:(${amount})\\s*${label}\\s*)?`).join("") +
    "$",
  "iu",
);

function readNanos(parts: (string | undefined)[]) {
  return units.reduce((total, unit, index) => {
    const value = parts[index];
    if (!value) return total;
    const [whole, fraction = ""] = value.split(/[.,]/);
    const scale = 10n ** BigInt(fraction.length);
    const decimals =
      (BigInt(fraction || "0") * unit.nanos + scale / 2n) / scale;
    return total + BigInt(whole) * unit.nanos + decimals;
  }, 0n);
}

function secondsText(nanos: bigint, separator: string) {
  const fraction = String(nanos % nanosPerSecond)
    .padStart(9, "0")
    .replace(/0+$/, "");
  return (
    String(nanos / nanosPerSecond) + (fraction ? separator + fraction : "")
  );
}

export function formatConfigDuration(value: string) {
  const match =
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d{1,9})?)S)?)?$/.exec(
      value,
    );
  if (!match) return "";

  let remaining = readNanos(match.slice(1));
  if (remaining === 0n) return "";

  return units
    .flatMap(({ label, nanos }) => {
      if (nanos === nanosPerSecond) {
        return remaining ? [`${secondsText(remaining, ",")} ${label}`] : [];
      }
      const count = remaining / nanos;
      remaining %= nanos;
      return count ? [`${count} ${label}`] : [];
    })
    .join(" ");
}

export function parseConfigDuration(value: string) {
  const match = durationText.exec(value.trim());
  if (!match) return undefined;
  const nanos = readNanos(match.slice(1));
  if (nanos < nanosPerSecond) return undefined;
  return `PT${secondsText(nanos, ".")}S`;
}
