export const enrollmentStates = {
  available: { label: "Đủ điều kiện", tone: "success" },
  registered: { label: "Đã đăng ký", tone: "success" },
  duplicate: { label: "Đã đăng ký lớp khác", tone: "danger" },
  closed: { label: "Ngoài thời gian đăng ký", tone: "danger" },
  creditLimit: { label: "Vượt giới hạn tín chỉ", tone: "danger" },
  missing: { label: "Thiếu tiên quyết", tone: "warning" },
  conflict: { label: "Trùng lịch", tone: "danger" },
  full: { label: "Lớp đã đủ", tone: "danger" },
} as const;
