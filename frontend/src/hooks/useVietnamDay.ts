import { useEffect, useState } from "react";
import { today } from "../context/AcademicContext";

export function useVietnamDay() {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const update = () => setDay(today());
    const midnight = Date.parse(`${day}T00:00:00+07:00`) + 86_400_000;
    const timer = window.setTimeout(update, Math.max(0, midnight - Date.now()));
    window.addEventListener("focus", update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", update);
    };
  }, [day]);
  return day;
}
