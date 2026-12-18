import { formatScore } from "../../utils/formatScore";
import "./transcript-score.css";

// The default enrollment.grading.grade-scale in application.yaml.
const score10Bands = [
  { minimum: 9, letter: "A+" },
  { minimum: 8.5, letter: "A" },
  { minimum: 7.8, letter: "B+" },
  { minimum: 7, letter: "B" },
  { minimum: 6.3, letter: "C+" },
  { minimum: 5.5, letter: "C" },
  { minimum: 4.8, letter: "D+" },
  { minimum: 4, letter: "D" },
  { minimum: 0, letter: "F" },
];

export function score10Band(score: number | null) {
  if (score == null || !Number.isFinite(score) || score > 10) return undefined;
  return score10Bands.find(({ minimum }) => score >= minimum)?.letter;
}

export function TranscriptScore({
  value,
  band,
}: {
  value: number | string | null;
  band?: string | null;
}) {
  if (value == null) return <>—</>;
  const display = formatScore(value, typeof value === "string" && value.trim() ? value : "—");
  if (!band) return <>{display}</>;
  return (
    <span className="transcript-score" data-grade={band}>
      {display}
    </span>
  );
}
