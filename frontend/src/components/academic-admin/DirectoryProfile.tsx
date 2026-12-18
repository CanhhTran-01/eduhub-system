import { BookOpen, GraduationCap, UserRound } from "lucide-react";
import { StatusBadge } from "../common/StatusBadge";
import { Detail } from "./AcademicUI";
import "./directory-profile.css";

export function DirectoryProfile({
  kind,
  name,
  code,
  status,
  sections,
  teachingSubjects,
}: {
  kind: "student" | "lecturer";
  name: string;
  code: string;
  status: unknown;
  sections: { title: string; items: [string, unknown][] }[];
  teachingSubjects?: {
    id: number;
    subjectCode: string;
    subjectName: string;
    credits: number;
  }[];
}) {
  const Icon = kind === "lecturer" ? UserRound : GraduationCap;
  return (
    <div className="directory-profile">
      <header className="directory-profile-identity">
        <span className="directory-profile-icon">
          <Icon size={24} aria-hidden="true" />
        </span>
        <div>
          <h3>{name}</h3>
          <p>
            {kind === "lecturer" ? "Mã giảng viên" : "Mã sinh viên"}{" "}
            <strong>{code}</strong>
          </p>
        </div>
        <StatusBadge status={status} />
      </header>
      {sections.map(({ title, items }) => (
        <section className="directory-profile-section" key={title}>
          <h4>{title}</h4>
          <Detail items={items} />
        </section>
      ))}
      {teachingSubjects && (
        <section className="directory-profile-section directory-profile-subjects">
          <h4>
            <BookOpen size={18} aria-hidden="true" /> Học phần có thể giảng dạy
            <span>{teachingSubjects.length} học phần</span>
          </h4>
          {teachingSubjects.length ? (
            <ul className="directory-profile-subject-list">
              {teachingSubjects.map(
                ({ id, subjectName, subjectCode, credits }) => (
                  <li key={id}>
                    <strong>{subjectName}</strong>
                    <span>{subjectCode}</span>
                    <small>{credits} tín chỉ</small>
                  </li>
                ),
              )}
            </ul>
          ) : (
            <p>Hồ sơ chưa có học phần giảng dạy.</p>
          )}
        </section>
      )}
    </div>
  );
}
