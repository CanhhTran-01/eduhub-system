import { Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { PortalDialog } from "../../components/common/PortalDialog";

function normalizeSearch(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d");
}

export function matchesTimetableSearch(
  terms: readonly string[],
  ...fields: (string | number | null | undefined)[]
) {
  if (!terms.length) return true;
  const text = normalizeSearch(fields.join(" "));
  return terms.every((term) => text.includes(term));
}

function TimetableSearch({ onSearch }: { onSearch: (query: string) => void }) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      onSearch(normalizeSearch(query).trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, onSearch]);

  return (
    <label className="timetable-dialog-search">
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        aria-label="Tìm theo từ khóa"
        placeholder="Tìm theo từ khóa…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
    </label>
  );
}

export function TimetableListDialog({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: (terms: readonly string[]) => ReactNode;
}) {
  const [query, setQuery] = useState("");

  return (
    <PortalDialog
      title={title}
      subtitle={subtitle}
      headerAction={<TimetableSearch onSearch={setQuery} />}
      className="timetable-list-dialog"
      onClose={onClose}
    >
      {children(query ? query.split(/\s+/) : [])}
    </PortalDialog>
  );
}
