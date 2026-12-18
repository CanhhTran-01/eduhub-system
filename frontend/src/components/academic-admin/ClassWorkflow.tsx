import "./class-workflow.css";

type Stage = "classes" | "planning" | "publication";

export function ClassWorkflow({
  stage,
  onClasses,
  onPlanning,
  onPublication,
}: {
  stage: Stage;
  onClasses: () => void;
  onPlanning: () => void;
  onPublication: () => void;
}) {
  const steps = [
    { id: "classes", title: "Gợi ý và mở lớp", hint: "Chốt số lớp, sức chứa", action: onClasses },
    { id: "planning", title: "Xếp và duyệt lịch", hint: "Kiểm tra thời gian, phòng", action: onPlanning },
    { id: "publication", title: "Công bố", hint: "Mở cho sinh viên đăng ký", action: onPublication },
  ] as const;

  return (
    <nav className="class-workflow" aria-label="Quy trình mở đăng ký">
      {steps.map((step, index) => (
        <button
          key={step.id}
          type="button"
          className={stage === step.id ? "active" : undefined}
          aria-current={stage === step.id ? "step" : undefined}
          onClick={step.action}
        >
          <span>{index + 1}</span>
          <strong>{step.title}</strong>
          <small>{step.hint}</small>
        </button>
      ))}
    </nav>
  );
}
