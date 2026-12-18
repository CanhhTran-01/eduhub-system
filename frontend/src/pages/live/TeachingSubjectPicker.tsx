import { useId, useState } from "react";
import { BookOpen, Search, X } from "lucide-react";
import type { SubjectSimpleResponse } from "../../services/api/backendContract";
import "./teaching-subject-picker.css";

export function TeachingSubjectPicker({
  subjects,
  historicalSubjects,
  selected,
  onChange,
}: {
  subjects: SubjectSimpleResponse[];
  historicalSubjects: SubjectSimpleResponse[];
  selected: number[];
  onChange: (ids: number[]) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const searchId = useId();
  const titleId = useId();
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  const query = normalize(keyword.trim());
  const visible = subjects.filter((subject) =>
    normalize(subject.subjectCode + " " + subject.subjectName).includes(query),
  );
  const chosen = [...subjects, ...historicalSubjects].filter((subject) =>
    selected.includes(subject.id),
  );
  const hasHistorical = historicalSubjects.some(({ id }) =>
    selected.includes(id),
  );
  return (
    <section className="teaching-picker" aria-labelledby={titleId}>
      <div className="teaching-picker-heading">
        <h3 id={titleId}>
          <BookOpen size={18} aria-hidden="true" /> Học phần có thể giảng dạy
        </h3>
        <span aria-live="polite">Đã chọn {selected.length}</span>
      </div>
      <p className="teaching-picker-hint">
        Chọn ít nhất một học phần mà giảng viên có thể giảng dạy.
      </p>
      {chosen.length > 0 && (
        <ul className="teaching-picked" aria-label="Học phần đã chọn">
          {chosen.map((subject) => {
            const historical = historicalSubjects.some(
              ({ id }) => id === subject.id,
            );
            return (
              <li key={subject.id}>
                <button
                  type="button"
                  data-historical={historical}
                  onClick={() =>
                    onChange(selected.filter((id) => id !== subject.id))
                  }
                  aria-label={`Bỏ chọn ${subject.subjectName}${historical ? " (ngoài danh mục đang mở)" : ""}`}
                >
                  <span>
                    <strong>{subject.subjectCode}</strong> {subject.subjectName}
                    {historical && <small>Ngoài danh mục đang mở</small>}
                  </span>
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {hasHistorical && (
        <p className="teaching-picker-hint teaching-picker-history">
          Hệ thống giữ các học phần ngoài danh mục đang mở khi bạn chỉ sửa thông
          tin hồ sơ.
        </p>
      )}
      <label className="teaching-search" htmlFor={searchId}>
        <Search size={17} aria-hidden="true" />
        <input
          id={searchId}
          type="search"
          aria-label="Tìm học phần theo mã hoặc tên"
          placeholder="Tìm theo mã hoặc tên học phần…"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </label>
      <div
        className="teaching-options"
        role="group"
        aria-label="Danh mục học phần đang mở"
      >
        {!visible.length && (
          <p role="status">
            {query
              ? "Không tìm thấy học phần phù hợp."
              : "Chưa có học phần đang mở."}
          </p>
        )}
        {visible.map((subject) => (
          <label className="teaching-option" key={subject.id}>
            <input
              type="checkbox"
              checked={selected.includes(subject.id)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...selected, subject.id]
                    : selected.filter((id) => id !== subject.id),
                )
              }
            />
            <span>
              <strong>{subject.subjectName}</strong>
              <small>
                {subject.subjectCode} · {subject.credits} tín chỉ
              </small>
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}
