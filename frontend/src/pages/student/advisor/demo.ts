import { formatAdvisorScore } from "./feedback";
export type DemoTool = [name: string, label: string];
export type DemoOverride = { grades?: number[]; locked?: boolean[] };
type DemoUserMessage = { role: "user"; text: string; override?: DemoOverride };
export type DemoAnswer = {
  role: "ai";
  text: string;
  tools: DemoTool[];
  kind?: "review" | "exam";
  card?: "source" | "impact" | "scenario";
  g?: number[];
  term?: number;
  grad?: number;
  locked?: boolean[];
  proposed?: boolean;
  processingMs?: number;
};
export type DemoMessage = DemoUserMessage | DemoAnswer;
export type DemoState = {
  grades: number[];
  locked: boolean[];
  term: number;
  grad: number;
  hasScenario: boolean;
  lastCourse?: number;
  preview?: { g: number[]; term?: number; grad?: number } | null;
};
export type DemoSession = {
  id: string;
  title: string;
  pin: boolean;
  state: DemoState;
  messages: DemoMessage[];
  customTitle?: boolean;
};
type DemoStore = {
  sessions: DemoSession[];
  current: string | null;
  termGoal?: number | string | null;
  graduationGoal?: number | string | null;
};
export const courses = [
    "Spring Boot",
    "Database Systems",
    "Computer Networks",
    "Software Engineering",
    "English",
    "Data Structures",
  ],
  vals = [0, 1, 1.5, 2, 2.5, 3, 3.5, 4],
  letters = ["F", "D", "D+", "C", "C+", "B", "B+", "A"],
  base = [4, 4, 2.5, 3.5, 3.5, 3.5],
  grade = (v: number) => letters[vals.indexOf(v)] || "—",
  fmt = (v: number) => formatAdvisorScore(Number(Number(v).toFixed(6))),
  ceil = (v: number) => Math.ceil((v - 1e-9) * 100) / 100,
  calc = (g: number[], grad: number) => {
    let s = g.reduce((a, b) => a + b, 0) * 3;
    return {
      term: s / 18,
      cum: (162 + s) / 78,
      remain: (grad * 120 - 162 - s) / 42,
    };
  },
  normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/,/g, ".");
export const fresh = (): DemoState => ({
  grades: [...base],
  locked: [false, false, true, false, false, false],
  term: 3.5,
  grad: 3.2,
  hasScenario: false,
});
export const id = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function loadStore(): DemoStore {
  try {
    const saved = JSON.parse(
      localStorage.getItem("eduhub-v5") || "null",
    ) as DemoStore | null;
    if (saved && Array.isArray(saved.sessions) && saved.sessions.length)
      return saved;
  } catch {}
  const initial: DemoStore = {
    sessions: [
      {
        id: id(),
        title: "Kế hoạch GPA kỳ này",
        pin: true,
        state: fresh(),
        messages: [],
      },
      {
        id: id(),
        title: "Hỏi đáp điều kiện tiên quyết",
        pin: false,
        state: fresh(),
        messages: [
          { role: "user", text: "Điều kiện tiên quyết là gì?" },
          {
            role: "ai",
            text: "Môn tiên quyết là môn cần hoàn thành theo quy định trước khi học một môn phụ thuộc. Ví dụ minh họa: Spring Boot → Microservices. Điều kiện cụ thể phải đối chiếu chương trình đào tạo của bạn.",
            tools: [
              ["search_regulations", "Tra cứu tài liệu mẫu"],
              ["get_curriculum", "Đọc chuỗi môn minh họa"],
            ],
            card: "source",
          },
        ],
      },
    ],
    current: null,
  };
  initial.current = initial.sessions[0].id;
  return initial;
}

export const store = loadStore();
// Profile owns both official GPA goals. AI only reads this mock projection.
// The simulator uses its own sample goals and course data.
export function readProfileGoals() {
  const validGoal = (value: unknown, fallback: number) =>
    value !== null &&
    value !== undefined &&
    value !== "" &&
    Number.isFinite(Number(value)) &&
    Number(value) >= 0 &&
    Number(value) <= 4
      ? Number(value)
      : fallback;
  return {
    termGoal: validGoal(store.termGoal, 3.5),
    graduationGoal: validGoal(store.graduationGoal, 3.2),
  };
}
const T: Record<string, DemoTool> = {
  profile: ["get_academic_profile", "Đọc hồ sơ học tập mẫu"],
  rag: ["search_regulations", "Truy xuất tài liệu quy chế mẫu"],
  curr: ["get_curriculum", "Đọc chương trình đào tạo mẫu"],
  impact: ["analyze_prerequisites", "Phân tích đồ thị tiên quyết"],
  sim: ["simulate_gpa", "Tính GPA theo trọng số tín chỉ"],
  solver: ["solve_gpa_goal", "Tìm tổ hợp điểm hợp lệ"],
  verify: ["verify_scenario", "Kiểm tra hai mục tiêu GPA"],
  exam: ["solve_exam_score", "Tính ngược và kiểm tra ngưỡng điểm thi"],
};
function scenario(
  s: DemoState,
  text: string,
  tools: DemoTool[],
  g = s.grades,
  proposed = false,
): DemoAnswer {
  let c = calc(g, s.grad);
  return {
    role: "ai",
    text:
      text +
      `\n\nGPA học kỳ dự kiến ${fmt(c.term)}, GPA tích lũy cuối kỳ ${fmt(c.cum)}. Với mục tiêu tốt nghiệp ${fmt(s.grad)}, 42 tín chỉ tiếp theo cần trung bình ít nhất ${fmt(Math.max(0, ceil(c.remain)))} (làm tròn ngưỡng lên). ${c.remain > 4 ? "Mức này vượt 4.00 trong kế hoạch giả định." : "Đây là cận trung bình, chưa xác nhận tổ hợp điểm hoặc điều kiện tốt nghiệp."}${g.includes(0) ? " Có điểm F; mô hình mẫu chưa xét học lại thay điểm." : ""}`,
    tools,
    card: "scenario",
    g: [...g],
    term: s.term,
    grad: s.grad,
    locked: [...s.locked],
    proposed,
  };
}
function solve(
  s: DemoState,
  caps: Record<number, number>,
  messages: DemoMessage[],
): number[] | null {
  let best: number[] | null = null,
    score = Infinity;
  const seen = new Set(
    messages.flatMap((message) =>
      message.role === "ai" && message.proposed && message.g
        ? [message.g.join(",")]
        : [],
    ),
  );
  let backup: number[] | null = null,
    bscore = Infinity;
  function dfs(i: number, a: number[], sum: number) {
    if (sum + 4 * (6 - i) + 1e-9 < s.term * 6) return;
    if (i === 6) {
      if (sum / 6 + 1e-9 < s.term) return;
      let cost =
        a.reduce(
          (v, x, j) =>
            v + (x === s.grades[j] ? 0 : 100 + Math.abs(x - s.grades[j]) * 10),
          0,
        ) +
        (sum / 6 - s.term);
      if (cost < bscore) {
        backup = [...a];
        bscore = cost;
      }
      if (!seen.has(a.join(",")) && cost < score) {
        best = [...a];
        score = cost;
      }
      return;
    }
    for (const v of (s.locked[i] ? [s.grades[i]] : vals).filter(
      (v) => caps[i] === undefined || v <= caps[i],
    ))
      dfs(i + 1, [...a, v], sum + v);
  }
  dfs(0, [], 0);
  return best || backup;
}
export function plan(
  raw: string,
  current: DemoSession,
  override?: DemoOverride,
) {
  let s = structuredClone(current.state),
    goals = readProfileGoals(),
    q = normalize(raw),
    ai = (
      text: string,
      tools: DemoTool[] = [],
      extra: Partial<DemoAnswer> = {},
    ): DemoAnswer => ({
      role: "ai",
      text,
      tools,
      ...extra,
    });
  let mt = q.match(
      /(?:gpa (?:hoc )?ky|muc tieu (?:hoc )?ky|ky nay toi muon gpa)\s*(?:la|dat|len|:|=)?\s*([0-4](?:\.\d+)?)/,
    ),
    mg = q.match(
      /(?:tot nghiep|dai han)\s*(?:la|dat|gpa|len|thanh|:|=)?\s*([0-4](?:\.\d+)?)/,
    );
  s.term = goals.termGoal;
  s.grad = goals.graduationGoal;
  let idx = [
    "spring",
    "database",
    "network",
    "software",
    "english",
    "data structure",
  ].findIndex((n) => q.includes(n));
  if (idx < 0 && /(mon nay|mon do|mon vua)/.test(q)) idx = s.lastCourse ?? -1;
  let gm = raw.match(/(?:^|\s|=)([A-F]\+?)(?=\s|[?.!,]|$)/);
  let fail = idx >= 0 && /truot|khong dat|rot mon/.test(q),
    changed = false,
    caps: Record<number, number> = {};
  if (fail) {
    s.grades[idx] = 0;
    s.locked[idx] = true;
    s.lastCourse = idx;
    changed = true;
  } else if (idx >= 0 && gm && letters.includes(gm[1].toUpperCase())) {
    if (/toi da|khong qua|cao nhat/.test(q)) {
      caps[idx] = vals[letters.indexOf(gm[1].toUpperCase())];
    } else {
      s.grades[idx] = vals[letters.indexOf(gm[1].toUpperCase())];
      s.locked[idx] = true;
      s.lastCourse = idx;
      changed = true;
    }
  }
  let result: DemoAnswer;
  if (override) {
    s = {
      ...s,
      grades: override.grades || s.grades,
      locked: override.locked || s.locked,
      preview: null,
    };
    result = scenario(
      s,
      "Tôi đã nhận bộ điểm giả định. Kết quả dưới đây được tính theo mục tiêu GPA hiện tại trong hồ sơ của bạn.",
      [T.profile, T.sim, T.verify],
    );
    s.hasScenario = true;
    return { result, state: s };
  } else if (/^(xin chao|chao|hello|hi)[!. ]*$/.test(q)) {
    result = ai(
      "Chào bạn. Tôi có thể hỗ trợ hỏi đáp học vụ, phân tích GPA và lập kế hoạch học tập. Bạn muốn tìm hiểu gì?",
    );
  } else if (
    /(?:doi|cap nhat|chinh|dat lai|sua|thay doi) (?:lai )?(?:muc tieu|gpa).*?(?:ky|tot nghiep)/.test(
      q,
    ) ||
    (mt && Math.abs(+mt[1] - s.term) > 1e-9) ||
    (mg && Math.abs(+mg[1] - s.grad) > 1e-9)
  ) {
    return {
      result: ai(
        `Mục tiêu GPA hiện tại trong hồ sơ là ${fmt(s.term)} cho học kỳ và ${fmt(s.grad)} cho tốt nghiệp. Tôi chỉ đọc các mục tiêu này, không thể thay đổi trong hội thoại. Bạn có thể cập nhật tại Profile cá nhân của EduHub rồi quay lại để phân tích theo mục tiêu mới.`,
        [T.profile],
      ),
      state: structuredClone(current.state),
    };
  } else if (/danh gia.*hoc tap|tinh hinh hoc tap/.test(q)) {
    result = ai(
      "Hồ sơ mẫu hiện có GPA tích lũy 2.70 trên 60 tín chỉ tính GPA. Bạn đã hoàn thành 60/120 tín chỉ trong kế hoạch minh họa. Mục tiêu kỳ là " +
        fmt(goals.termGoal) +
        " và mục tiêu tốt nghiệp chính là " +
        fmt(goals.graduationGoal) +
        ".\n\nĐể đánh giá chi tiết xu hướng qua từng kỳ hoặc cảnh báo học vụ, cần lịch sử điểm và quy chế thực tế; dữ liệu demo chưa có. Bạn có thể bắt đầu bằng cách tìm phương án đạt mục tiêu kỳ.",
      [T.profile],
      { kind: "review" },
    );
  } else if (
    /phan tich.*muc tieu.*tot nghiep|kha nang.*tot nghiep|gpa.*tot nghiep/.test(
      q,
    ) &&
    !fail &&
    !changed
  ) {
    result = scenario(
      s,
      "Tôi phân tích mục tiêu dài hạn trên kế hoạch minh họa 120 tín chỉ, không học lại thay điểm. Kết quả chỉ đánh giá GPA, không xác nhận đủ điều kiện tốt nghiệp.",
      [T.profile, T.curr, T.sim, T.verify],
    );
  } else if (/diem thi|can thi/.test(q)) {
    let p = q.match(/qua trinh\s*(?:la|=|:)?\s*(\d+(?:\.\d+)?)/),
      t = q.match(
        /(?:tong ket|muc tieu diem)\s*(?:la|=|:|dat)?\s*(\d+(?:\.\d+)?)/,
      );
    if (p && t && +p[1] <= 10 && +t[1] <= 10) {
      let ans: number | null = null;
      for (let i = 0; i <= 1000; i++)
        if (
          Math.round((0.3 * +p[1] + (0.7 * i) / 100 + 1e-10) * 10) / 10 >=
          +t[1]
        ) {
          ans = i / 100;
          break;
        }
      result = ai(
        `Với điểm quá trình ${p[1]} và mục tiêu tổng kết ${t[1]}, ${ans === null ? "không có điểm thi hợp lệ trong khoảng 0–10." : `bạn cần thi tối thiểu ${fmt(ans)}/10.`}\n\nTôi dùng quy tắc mẫu: quá trình 30%, thi 70%, làm tròn tổng kết một chữ số, bước điểm thi 0.01. Cần đối chiếu quy chế chính thức.`,
        [T.rag, T.exam, T.verify],
        { kind: "exam" },
      );
    } else
      result = ai(
        "Bạn cho tôi điểm quá trình và điểm tổng kết mục tiêu nhé. Ví dụ: điểm quá trình 6, muốn tổng kết 7.",
        [T.rag],
      );
  } else if (
    fail ||
    /phan tich.*tien quyet|anh huong.*tien quyet|truot mon/.test(q)
  ) {
    let c = calc(s.grades, s.grad),
      bad = s.grades[0] === 0;
    result = ai(
      `${fail ? `Tôi đã thử giả định ${courses[idx]} = F (chỉ trong kịch bản). ` : ""}${bad ? "Nếu bạn chưa từng đạt Spring Boot, Microservices bị chặn trực tiếp và Cloud Architecture có thể bị ảnh hưởng gián tiếp." : "Trong chuỗi môn mẫu, Spring Boot đang được giả định đạt; không có chặn phát sinh từ môn này."}\n\nGPA kỳ dự kiến: ${fmt(c.term)}; GPA tích lũy cuối kỳ: ${fmt(c.cum)}. Chưa có lịch mở môn và dữ liệu học lại nên chưa thể kết luận bạn chậm tốt nghiệp bao lâu.`,
      [T.profile, T.curr, T.impact, T.sim],
      { card: "impact", g: [...s.grades] },
    );
  } else if (
    /phuong an|goal solver|ke hoach gpa|muon.*gpa|dat.*gpa/.test(q) ||
    (mt && changed)
  ) {
    let g = solve(s, caps, current.messages);
    if (g)
      result = scenario(
        s,
        `Tôi đã tìm một tổ hợp điểm đáp ứng mục tiêu GPA kỳ ${fmt(s.term)}${caps[idx] !== undefined ? `, với ${courses[idx]} tối đa ${grade(caps[idx])}` : changed ? `, với ${courses[idx]} cố định ở ${grade(s.grades[idx])}` : ""}. Phương án ưu tiên ít thay đổi điểm so với kịch bản hiện tại; không giả định môn nào dễ hơn. Bạn có thể áp dụng hoặc yêu cầu một phương án khác.`,
        [T.profile, T.solver, T.verify],
        g,
        true,
      );
    else
      result = ai(
        `Không có tổ hợp điểm hợp lệ đạt GPA kỳ ${fmt(s.term)} khi giữ các môn đang cố định. GPA kỳ tối đa trong mô hình mẫu là ${fmt(s.grades.reduce((a, v, i) => a + (s.locked[i] ? Math.min(v, caps[i] ?? 4) : (caps[i] ?? 4)), 0) / 6)}. Bạn có thể nới ràng buộc hoặc cập nhật mục tiêu tại Profile cá nhân.`,
        [T.profile, T.solver, T.verify],
      );
  } else if (
    changed ||
    mt ||
    mg ||
    (/gpa|tinh lai|phan tich kich ban|ap dung/.test(q) &&
      !/la gi|quy che|cach tinh/.test(q))
  ) {
    result = scenario(
      s,
      changed
        ? `Tôi đã cập nhật giả định ${courses[idx]} = ${grade(s.grades[idx])} và cố định điểm này. Đây là kết quả mới.`
        : "Tôi đã tính lại kịch bản trên hồ sơ mẫu. Hai mục tiêu GPA kỳ và GPA tốt nghiệp được đánh giá độc lập.",
      [T.profile, T.sim, T.verify],
    );
  } else if (
    /tien quyet|quy che|hoc lai|tot nghiep|gpa|tin chi|hoc vu|mon hoc/.test(q)
  ) {
    let text;
    if (/tien quyet/.test(q))
      text =
        "Môn tiên quyết là môn cần hoàn thành theo điều kiện của chương trình đào tạo trước khi học môn phụ thuộc. Ví dụ trong dữ liệu mẫu: Spring Boot là tiên quyết của Microservices, và Microservices là tiên quyết của Cloud Architecture.\n\nNếu bạn chưa đạt Spring Boot, bạn có thể chưa đủ điều kiện học Microservices. Tôi có thể kiểm tra ảnh hưởng theo kịch bản cá nhân của bạn.";
    else if (/hoc lai/.test(q))
      text =
        "Theo định hướng EduHub, kết quả học lại mới nhất thay lượt cũ trong GPA tích lũy, không cộng trùng tín chỉ tính GPA. GPA từng kỳ vẫn giữ kết quả của kỳ đó. Đây là quy tắc thiết kế dự án, không phải xác nhận quy chế của trường.";
    else if (/tot nghiep/.test(q))
      text =
        "GPA chỉ là một phần của điều kiện tốt nghiệp. Ngoài GPA còn phải xét tín chỉ, học phần bắt buộc và các điều kiện khác theo chương trình đào tạo. Tôi chưa có quy chế chính thức để xác nhận các ngưỡng.";
    else
      text =
        "GPA được tính bằng tổng điểm hệ 4 nhân số tín chỉ, chia tổng tín chỉ tham gia tính GPA. GPA học kỳ chỉ xét lượt học của kỳ đó; GPA tích lũy dùng tập lượt học hợp lệ theo quy tắc nghiệp vụ. Điểm chưa có khác với điểm F.\n\nBạn có thể hỏi tôi cách đạt một mức GPA cụ thể dựa trên hồ sơ minh họa.";
    result = ai(text, [T.rag], { card: "source" });
  } else
    result = ai(
      "Tôi có thể giúp bạn hỏi đáp quy chế học vụ, tính GPA, tính điểm thi cần đạt, tìm phương án học tập và phân tích tiên quyết.\n\nBạn muốn tìm hiểu nội dung nào? Hãy thử hỏi “Điều kiện tiên quyết là gì?” hoặc “Nếu tôi trượt Spring Boot thì sao?”.",
      [],
    );
  if (result.card === "scenario" || result.card === "impact") {
    s.hasScenario = true;
    if (result.g && !result.proposed) s.grades = [...result.g];
    s.preview =
      result.proposed && result.g
        ? { g: [...result.g], term: result.term, grad: result.grad }
        : null;
  }
  return { result, state: s };
}
