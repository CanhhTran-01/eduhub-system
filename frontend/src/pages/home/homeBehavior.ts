/** DOM behavior for the public portal. */
import { closePortalDialog } from "../../utils/closePortalDialog";
import registrationSlide from "./assets/eduhub-hoc-phan.webp";
import scheduleSlide from "./assets/eduhub-lich-hoc.webp";
import academicsSlide from "./assets/eduhub-ket-qua.webp";
import advisorSlide from "./assets/eduhub-ai.png";
import gradesSlide from "./assets/eduhub-diem.png";
import planningSlide from "./assets/eduhub-xep-lich.png";

export function initializeHome(root: HTMLElement): () => void {
  const controller = new AbortController();
  const cleanups: Array<() => void> = [];
  let disposed = false;
  function listen<EventName extends keyof DocumentEventMap>(
    target: EventTarget,
    type: EventName,
    listener: (event: DocumentEventMap[EventName]) => void,
    options: AddEventListenerOptions = {},
  ) {
    target.addEventListener(type, listener as EventListener, {
      ...options,
      signal: controller.signal,
    });
  }
  const iconPaths: Record<string, string> = {
    home: '<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    "log-in": '<path d="M14 3h6v18h-6M3 12h12m-5-5 5 5-5 5"/>',
    "arrow-right": '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    "chevron-right": '<path d="m9 5 7 7-7 7"/>',
    "chevron-left": '<path d="m15 5-7 7 7 7"/>',
    search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
    "arrow-up-right": '<path d="M7 17 17 7M7 7h10v10"/>',
    "book-open":
      '<path d="M12 5c-3-2-7-2-10-1v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Zm0 0v15"/>',
    "graduation-cap":
      '<path d="m2 9 10-5 10 5-10 5L2 9Zm4 2v6c4 3 8 3 12 0v-6m4-2v7"/>',
    calendar:
      '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2m4 0h2m-8 3h2"/>',
    chart: '<path d="M4 3v17h17M9 16v-5m5 5V7m5 9v-3"/>',
    sparkles:
      '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3ZM20 2v4m-2-2h4M3 18v4m-2-2h4"/>',
    users:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',
    shield:
      '<path d="m12 3 9 4v5c0 5-9 9-9 9s-9-4-9-9V7l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    "check-circle": '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    layers:
      '<path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/>',
    headphones:
      '<path d="M3 14v-3a9 9 0 0 1 18 0v3m-1 4v1a3 3 0 0 1-3 3h-4"/><rect x="2" y="11" width="5" height="8" rx="2"/><rect x="17" y="11" width="5" height="8" rx="2"/>',
    "file-text":
      '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 12h8m-8 4h6"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    x: '<path d="m6 6 12 12M6 18 18 6"/>',
  };
  const icon = (name: string | undefined) =>
    `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${iconPaths[name ?? ""] || ""}</svg>`;
  root.querySelectorAll<HTMLElement>("[data-icon]").forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
  const findById = <ElementType extends HTMLElement = HTMLElement>(
    id: string,
  ) => root.querySelector<ElementType>(`[id="${id}"]`);
  function $<ElementType extends HTMLElement = HTMLElement>(
    id: string,
  ): ElementType {
    const element = findById<ElementType>(id);
    if (!element) throw new Error(`Không tìm thấy phần tử trang chủ: ${id}`);
    return element;
  }
  const htmlEntities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  const escapeHTML = (value: string) =>
    value.replace(/[&<>"']/g, (character) => htmlEntities[character]);
  const sampleNote =
    '<p class="sample-note">Nội dung minh họa. Vui lòng kiểm tra thông tin chính thức với đơn vị phụ trách đào tạo.</p>';
  const dialog = $<HTMLDialogElement>("detail-dialog");
  const closeDialog = (afterClose = () => {}) =>
    closePortalDialog(dialog, afterClose);
  function showDialog(category: string, title: string, html: string) {
    $("dialog-category").textContent = category;
    $("dialog-title").textContent = title;
    $("dialog-content").innerHTML = html;
    if (!dialog.open) dialog.showModal();
    else dialog.removeAttribute("data-closing");
    dialog.scrollTop = 0;
  }
  listen($("dialog-close"), "click", () => closeDialog());
  listen(dialog, "cancel", (event) => {
    event.preventDefault();
    closeDialog();
  });
  listen(dialog, "click", (event) => {
    const rect = dialog.getBoundingClientRect();
    if (
      event.target === dialog &&
      (event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom)
    )
      closeDialog();
  });
  const prefersReducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  function scrollToSection(section: HTMLElement) {
    section.scrollIntoView({
      behavior: prefersReducedMotion.matches ? "auto" : "smooth",
      block: "start",
    });
  }
  let loginHighlightTimer = 0;
  function focusLogin() {
    if (dialog.open) {
      closeDialog(focusLogin);
      return;
    }
    const target =
      findById("account") ??
      root.querySelector<HTMLElement>(".home-account-panel .login-submit");
    if (!target) return;
    target.scrollIntoView({
      behavior: prefersReducedMotion.matches ? "auto" : "smooth",
      block: "center",
    });
    target.focus({ preventScroll: true });
    const accessPanel = $("access");
    accessPanel.classList.add("is-highlighted", "is-revealed");
    clearTimeout(loginHighlightTimer);
    loginHighlightTimer = window.setTimeout(
      () => accessPanel.classList.remove("is-highlighted"),
      1600,
    );
  }
  cleanups.push(() => clearTimeout(loginHighlightTimer));
  root
    .querySelectorAll("[data-login]")
    .forEach((button) => listen(button, "click", focusLogin));
  // Giữ điều hướng trong trang tách khỏi hash điều hướng khu vực đã đăng nhập.
  root.querySelectorAll('a[href^="#"]').forEach((link) => {
    listen(link, "click", (event) => {
      const sectionId = link.getAttribute("href")?.slice(1) || "main";
      const section = findById(sectionId);
      if (!section) return;
      event.preventDefault();
      scrollToSection(section);
      section.setAttribute("tabindex", "-1");
      section.focus({ preventScroll: true });
    });
  });
  const menu = $("menu-toggle");
  listen(menu, "click", () => {
    const open = menu.getAttribute("aria-expanded") !== "true";
    menu.setAttribute("aria-expanded", String(open));
    $("nav-links").classList.toggle("open", open);
  });
  $("nav-links")
    .querySelectorAll("a")
    .forEach((link) =>
      listen(link, "click", () => {
        menu.setAttribute("aria-expanded", "false");
        $("nav-links").classList.remove("open");
      }),
    );
  listen($("dialog-content"), "click", (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest("[data-modal-login]")
    )
      focusLogin();
  });
  // Keyboard navigation for tabs, including roving tabindex.
  function bindTabs(
    container: HTMLElement,
    attribute: string,
    onSelect: (value: string | null) => void,
  ) {
    const buttons = [
      ...container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ];
    function select(button: HTMLButtonElement) {
      buttons.forEach((item) => {
        const selected = item === button;
        item.setAttribute("aria-selected", String(selected));
        item.tabIndex = selected ? 0 : -1;
      });
      onSelect(button.getAttribute(attribute));
    }
    buttons.forEach((button, index) => {
      listen(button, "click", () => select(button));
      listen(button, "keydown", (event) => {
        let next;
        if (event.key === "ArrowRight") next = (index + 1) % buttons.length;
        else if (event.key === "ArrowLeft")
          next = (index + buttons.length - 1) % buttons.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = buttons.length - 1;
        else return;
        event.preventDefault();
        select(buttons[next]);
        buttons[next].focus();
      });
    });
  }
  // Đây là bộ chọn nội dung giới thiệu; vai trò thực tế vẫn do phiên đăng nhập quyết định.
  bindTabs(
    root.querySelector<HTMLElement>(".audience-tabs")!,
    "data-audience",
    (audience) => {
      root.querySelectorAll<HTMLElement>(".audience-panel").forEach((panel) => {
        panel.hidden = panel.id !== `audience-${audience}-panel`;
      });
    },
  );
  root
    .querySelectorAll<HTMLButtonElement>("[data-audience-target]")
    .forEach((button) => {
      listen(button, "click", () => {
        const audienceTab = $(`audience-${button.dataset.audienceTarget}`);
        audienceTab.click();
        scrollToSection($("audiences"));
        audienceTab.focus({ preventScroll: true });
      });
    });
  const advisorQuestions: Record<string, string | undefined> = {
    gpa: "Làm sao để đạt mục tiêu GPA học kỳ của mình?",
    exam: "Mình cần đạt bao nhiêu điểm thi để qua học phần?",
    regulations: "Mình có thể tra cứu quy chế đăng ký học phần ở đâu?",
  };
  root
    .querySelectorAll<HTMLButtonElement>("[data-advisor-topic]")
    .forEach((button) => {
      listen(button, "click", () => {
        const question = advisorQuestions[button.dataset.advisorTopic ?? ""];
        if (!question) return;
        root.querySelectorAll("[data-advisor-topic]").forEach((topicButton) => {
          topicButton.setAttribute(
            "aria-pressed",
            String(topicButton === button),
          );
        });
        // Chỉ đổi câu hỏi gợi ý, không gửi yêu cầu AI khi chưa đăng nhập.
        $("advisor-question").textContent = question;
      });
    });
  const featureDetails: Record<
    string,
    { category: string; title: string; html: string } | undefined
  > = {
    registration: {
      category: "ĐĂNG KÝ HỌC PHẦN",
      title: "Chủ động xây dựng kế hoạch học kỳ",
      html: "<p>Trong không gian sinh viên, mở Đăng ký học phần để xem các lớp đang mở và lựa chọn kế hoạch phù hợp.</p><ul><li>Tìm học phần, xem lớp, lịch học và số tín chỉ.</li><li>Kiểm tra điều kiện tiên quyết, trùng lịch và giới hạn tín chỉ.</li><li>Gửi đăng ký, xem kết quả hoặc điều chỉnh trong thời gian cho phép.</li></ul>",
    },
    schedule: {
      category: "THỜI KHÓA BIỂU",
      title: "Lịch học và giảng dạy, rõ ràng theo tuần",
      html: "<p>Sinh viên mở Thời khóa biểu; giảng viên mở Lịch giảng dạy trong không gian của mình.</p><ul><li>Chuyển tuần để tra cứu các buổi học.</li><li>Xem học phần, lớp, giờ học và phòng học.</li><li>Đối chiếu lịch khi lên kế hoạch học tập hoặc giảng dạy.</li></ul>",
    },
    academics: {
      category: "HỌC VỤ CÁ NHÂN",
      title: "Theo dõi kết quả, hướng tới mục tiêu của bạn",
      html: "<p>Mở Học vụ cá nhân để xem kết quả học tập theo học kỳ và thông tin tích lũy hiện có.</p><ul><li>Tra cứu điểm học phần và tổng quan học kỳ.</li><li>Theo dõi tín chỉ, GPA và tiến độ theo dữ liệu được quản lý.</li><li>Đặt mục tiêu GPA trong hồ sơ để trợ lý AI hỗ trợ phân tích.</li></ul>",
    },
    advisor: {
      category: "TRỢ LÝ HỌC TẬP AI",
      title: "Thêm một người bạn đồng hành trong việc học",
      html: "<p>Với tài khoản sinh viên, mở Trợ lý AI để đặt câu hỏi theo nhu cầu học tập của bạn.</p><ul><li>Tra cứu quy chế từ nguồn tài liệu học vụ hiện có.</li><li>Xem tổng quan học tập và tìm phương án cho mục tiêu GPA học kỳ.</li><li>Phân tích ảnh hưởng của điều kiện tiên quyết.</li><li>Tính điểm thi cần đạt từ điểm quá trình bạn cung cấp.</li></ul><p>Các kết quả phân tích dựa trên dữ liệu hiện có và các giả định được nêu rõ; trợ lý không sửa điểm hay gửi đăng ký thay bạn.</p>",
    },
    management: {
      category: "QUẢN LÝ ĐÀO TẠO",
      title: "Kết nối công việc học vụ trong một không gian",
      html: "<p>Không gian quản lý học vụ tập trung các công việc tổ chức đào tạo của nhà trường.</p><ul><li>Tiếp nhận danh sách nhập học, theo dõi sinh viên và giảng viên.</li><li>Quản lý danh mục học phần, học kỳ, lớp và phòng học.</li><li>Tổ chức thời khóa biểu và quản lý điểm thi học phần.</li><li>Cập nhật nguồn tri thức phục vụ hỏi đáp cùng trợ lý AI.</li></ul>",
    },
  };
  root
    .querySelectorAll<HTMLButtonElement>("[data-feature]")
    .forEach((button) => {
      listen(button, "click", () => {
        const feature = featureDetails[button.dataset.feature ?? ""];
        if (!feature) return;
        showDialog(
          feature.category,
          feature.title,
          `${feature.html}<button type="button" class="primary" data-modal-login>Đăng nhập để sử dụng</button>`,
        );
      });
    });
  listen(document, "keydown", (event) => {
    if (event.key === "Escape" && $("nav-links").classList.contains("open")) {
      $("nav-links").classList.remove("open");
      menu.setAttribute("aria-expanded", "false");
      menu.focus();
    }
  });
  const documents: Record<string, { title: string; html: string } | undefined> =
    {
      regulations: {
        title: "Quy chế đào tạo đại học",
        html: "<p>Mục tài liệu đề xuất giúp sinh viên tra cứu các nội dung liên quan đến học vụ.</p><ul><li>Đăng ký và điều chỉnh học phần.</li><li>Đánh giá kết quả học tập và tích lũy tín chỉ.</li><li>Điều kiện xét tốt nghiệp và các thủ tục học vụ.</li></ul><p>Văn bản chính thức cần được cập nhật bởi đơn vị quản lý trước khi hệ thống đi vào sử dụng.</p>",
      },
      certificate: {
        title: "Đề nghị xác nhận sinh viên",
        html: '<p>Quy trình đề xuất cho yêu cầu xác nhận sinh viên trực tuyến:</p><ol><li>Đăng nhập vào cổng thông tin đào tạo.</li><li>Chọn Dịch vụ sinh viên → Đề nghị xác nhận sinh viên.</li><li>Chọn mục đích sử dụng, kiểm tra thông tin và gửi yêu cầu.</li><li>Theo dõi trạng thái và hướng dẫn nhận kết quả.</li></ol><button class="primary" data-modal-login>Đến phần đăng nhập</button>',
      },
      transcript: {
        title: "Đề nghị cấp bảng điểm",
        html: '<p>Quy trình đề xuất cho yêu cầu cấp bảng điểm:</p><ol><li>Đăng nhập và kiểm tra kết quả học tập.</li><li>Chọn Dịch vụ sinh viên → Đề nghị cấp bảng điểm.</li><li>Điền mục đích, phạm vi học kỳ và thông tin nhận kết quả.</li><li>Gửi yêu cầu và theo dõi quá trình xử lý.</li></ol><button class="primary" data-modal-login>Đến phần đăng nhập</button>',
      },
    };
  root
    .querySelectorAll<HTMLButtonElement>("[data-document]")
    .forEach((button) =>
      listen(button, "click", () => {
        const doc = documents[button.dataset.document ?? ""];
        if (!doc) return;
        showDialog("VĂN BẢN & BIỂU MẪU", doc.title, doc.html + sampleNote);
      }),
    );
  function showHelp(type: string | undefined) {
    if (type === "password")
      showDialog(
        "HỖ TRỢ TÀI KHOẢN",
        "Hướng dẫn lấy lại mật khẩu",
        "<p>Liên hệ quản trị viên của nhà trường để được hỗ trợ. Chuẩn bị mã tài khoản và địa chỉ email đã đăng ký.</p>",
      );
    else
      showDialog(
        "HỖ TRỢ HỌC VỤ",
        "Liên hệ bộ phận đào tạo",
        "<p>Khi cần hỗ trợ, chuẩn bị mã sinh viên, học kỳ và nội dung cụ thể cần được giải đáp. Các vấn đề thường gặp gồm đăng ký học phần, lịch học, kết quả học tập và thủ tục sinh viên.</p><p>Thông tin liên hệ chính thức cần được đơn vị quản lý bổ sung trước khi đưa hệ thống vào sử dụng.</p>",
      );
  }
  root
    .querySelectorAll<HTMLButtonElement>("[data-help]")
    .forEach((button) =>
      listen(button, "click", () => showHelp(button.dataset.help)),
    );

  // Banner: hòa ảnh 950ms, nhịp xem 5800ms, ảnh chụp phóng rất nhẹ; banner chữ không phóng.
  // Tải/giải mã ảnh trước khi chuyển; dừng khi hover, focus bàn phím, mở hộp thoại hoặc ẩn tab.
  // Muốn đổi ảnh hoặc chú thích thì sửa mảng slides bên dưới.
  const slides = [
    {
      src: registrationSlide,
      cat: "Học vụ",
      title: "Đăng ký học phần",
      alt: "Đăng ký học phần · Theo dõi kế hoạch mở lớp",
      text: "Đăng nhập bằng tài khoản sinh viên, mở mục Đăng ký học phần và kiểm tra các lớp đang mở trong kỳ.",
    },
    {
      src: scheduleSlide,
      cat: "Lịch học",
      title: "Xem thời khóa biểu",
      alt: "Thời khóa biểu · Xem lịch học và phòng học",
      text: "Mở mục Thời khóa biểu sau khi đăng nhập để tra cứu lịch học, giờ học và phòng học theo tuần.",
    },
    {
      src: academicsSlide,
      cat: "Kết quả học tập",
      title: "Tra cứu điểm và tín chỉ",
      alt: "Kết quả học tập · Tra cứu điểm và tín chỉ",
      text: "Mở mục Học vụ cá nhân để xem kết quả học tập và theo dõi số tín chỉ đã tích lũy.",
    },
    {
      src: advisorSlide,
      cat: "Trợ lý học tập AI",
      title: "Hỏi nhanh, học đúng",
      alt: "Trợ lý học tập AI · Hỏi đáp và phân tích kế hoạch học tập",
      text: "Tra cứu quy chế, phân tích mục tiêu GPA và tìm hướng học phù hợp với dữ liệu của bạn.",
      overlay: {
        cat: "EduHub AI",
        title: "Hỏi nhanh\nhọc đúng",
        subtitle: "Trợ lý học tập",
      },
    },
    {
      src: gradesSlide,
      cat: "Quản lý kết quả",
      title: "Theo dõi tiến độ học tập",
      alt: "Quản lý kết quả · Theo dõi điểm và tiến độ học tập",
      text: "Xem điểm học phần, tín chỉ tích lũy và những cột mốc quan trọng trong hành trình học tập.",
      overlay: {
        cat: "Học vụ cá nhân",
        title: "Theo dõi\ntiến độ",
        subtitle: "Điểm số · Tín chỉ · GPA",
      },
    },
    {
      src: planningSlide,
      cat: "Quản lý đào tạo",
      title: "Mở lớp và xếp lịch",
      alt: "Quản lý đào tạo · Mở lớp học phần và xếp thời khóa biểu",
      text: "Tổ chức lớp học phần, xếp lịch, phân phòng và công bố cho sinh viên đăng ký.",
      overlay: {
        cat: "Quản lý đào tạo",
        title: "Mở lớp,\nxếp lịch",
        subtitle: "Điều phối đào tạo liền mạch",
      },
    },
  ];
  (function initHeroCarousel() {
    const DURATION = 5800,
      FADE_TIME = 950;
    const carousel = findById("hero-carousel");
    const frame = findById("slides");
    if (!carousel || !frame || !slides.length) return;
    const box = carousel;
    const caption = $("slide-text");
    const progress = $("slide-progress-fill"),
      toggle = $("slide-toggle"),
      dots = $("slide-dots");
    const stage = box.querySelector<HTMLElement>(".stage")!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)"),
      n = slides.length;
    iconPaths.pause = '<path d="M8 5v14M16 5v14"/>';
    iconPaths.play = '<path d="m7 4 13 8-13 8z"/>';
    frame.innerHTML = slides
      .map(
        (s, i) =>
          `<figure class="slide is-banner${s.overlay ? " has-overlay" : ""}" role="group" aria-roledescription="slide" aria-label="${i + 1} / ${n}" aria-hidden="${i !== 0}"><img src="${s.src}" alt="${escapeHTML(s.alt)}" decoding="async" loading="eager" fetchpriority="${i ? "low" : "high"}" draggable="false">${s.overlay ? `<div class="slide-overlay" aria-hidden="true"><span>${escapeHTML(s.overlay.cat)}</span><strong>${escapeHTML(s.overlay.title).replaceAll("\n", "<br>")}</strong><small>${escapeHTML(s.overlay.subtitle)}</small></div>` : ""}</figure>`,
      )
      .join("");
    dots.innerHTML = slides
      .map(
        (s, i) =>
          `<button type="button" class="slide-dot" data-slide="${i}" aria-label="Ảnh ${i + 1}: ${escapeHTML(s.title)}" aria-controls="slides" aria-pressed="${i === 0}"></button>`,
      )
      .join("");
    const figs = [...frame.querySelectorAll<HTMLElement>(".slide")],
      dotButtons = [...dots.children];
    const ready = new Map<number, Promise<void>>();
    let cur = 0,
      requested = 0,
      requestId = 0,
      frameId = 0,
      lastTime: number | null = null,
      elapsed = 0;
    // Every fresh page load starts autoplay. Reduced-motion only disables visual motion.
    let changing = false,
      userPaused = false,
      hover = matchMedia("(hover: hover)").matches && stage.matches(":hover"),
      focus = false,
      inView = true,
      drag: { id: number; x: number; y: number } | null = null;
    let settleTimer = 0,
      captionTimer = 0,
      measureFrame = 0;
    const playbackAllowed = () =>
      !disposed &&
      !userPaused &&
      !hover &&
      !focus &&
      !drag &&
      !document.hidden &&
      inView &&
      !dialog.open;

    function ensureReady(index: number): Promise<void> {
      if (!ready.has(index)) {
        const image = figs[index].querySelector("img")!;
        ready.set(
          index,
          (async () => {
            if (!image.complete)
              await new Promise<void>((resolve, reject) => {
                listen(image, "load", () => resolve(), { once: true });
                listen(image, "error", reject, { once: true });
              });
            if (!image.naturalWidth)
              throw new Error("Banner image unavailable");
            if (image.decode) await image.decode();
          })().catch((error) => {
            ready.delete(index);
            throw error;
          }),
        );
      }
      return ready.get(index)!;
    }
    function renderProgress() {
      progress.style.transform = `scaleX(${Math.min(1, elapsed / DURATION)})`;
    }
    function renderToggle() {
      toggle.innerHTML = icon(userPaused ? "play" : "pause");
      toggle.setAttribute(
        "aria-label",
        userPaused ? "Tự động chuyển ảnh" : "Tạm dừng tự động chuyển ảnh",
      );
      toggle.setAttribute("aria-pressed", String(!userPaused));
    }
    function syncPlayback() {
      cancelAnimationFrame(frameId);
      frameId = 0;
      lastTime = null;
      const playing = playbackAllowed();
      box.classList.toggle("is-paused", !playing);
      caption.setAttribute("aria-live", playing ? "off" : "polite");
      if (playing && !changing) frameId = requestAnimationFrame(tick);
    }
    function tick(now: number) {
      if (!playbackAllowed() || changing) {
        syncPlayback();
        return;
      }
      if (lastTime !== null) elapsed += Math.min(now - lastTime, 100);
      lastTime = now;
      renderProgress();
      if (elapsed >= DURATION) {
        show(cur + 1, 1);
        return;
      }
      frameId = requestAnimationFrame(tick);
    }
    function updateCaption(index: number) {
      $("slide-cat").textContent = slides[index].cat;
      $("slide-title").textContent = slides[index].title;
      $("slide-count").textContent =
        String(index + 1).padStart(2, "0") + " / " + String(n).padStart(2, "0");
    }
    function animateCaption(index: number) {
      clearTimeout(captionTimer);
      caption.getAnimations().forEach((animation) => animation.cancel());
      if (motion.matches || !caption.animate) {
        updateCaption(index);
        return;
      }
      caption.animate(
        [
          { opacity: 1, transform: "translateY(0)" },
          { opacity: 0, transform: "translateY(-5px)" },
        ],
        { duration: 160, easing: "ease", fill: "forwards" },
      );
      captionTimer = window.setTimeout(() => {
        updateCaption(index);
        caption.getAnimations().forEach((animation) => animation.cancel());
        caption.animate(
          [
            { opacity: 0, transform: "translateY(7px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 460, easing: "cubic-bezier(.2,.65,.3,1)", fill: "both" },
        );
      }, 150);
    }
    async function show(index: number, direction = 1) {
      const target = (index + n) % n;
      requested = target;
      const token = ++requestId;
      if (target === cur && !changing) {
        elapsed = 0;
        renderProgress();
        syncPlayback();
        return;
      }
      changing = true;
      syncPlayback();
      try {
        await ensureReady(target);
      } catch {
        if (token !== requestId) return;
        requested = cur;
        changing = false;
        elapsed = 0;
        renderProgress();
        syncPlayback();
        return;
      }
      if (token !== requestId) return;
      clearTimeout(settleTimer);
      const outgoing = cur;
      figs.forEach((fig, i) => {
        if (i !== outgoing && i !== target)
          fig.classList.remove("is-active", "is-leaving");
        fig.setAttribute("aria-hidden", String(i !== target));
      });
      if (outgoing !== target) {
        figs[outgoing].classList.remove("is-active");
        figs[outgoing].classList.add("is-leaving");
      }
      figs[target].style.setProperty(
        "--slide-enter",
        (direction > 0 ? 12 : -12) + "px",
      );
      figs[target].classList.remove("is-leaving");
      figs[target].classList.add("is-active");
      cur = target;
      box.classList.add("is-transitioning");
      dotButtons.forEach((button, i) => {
        button.classList.toggle("is-current", i === cur);
        button.setAttribute("aria-pressed", String(i === cur));
      });
      animateCaption(cur);
      elapsed = 0;
      renderProgress();
      const finish = () => {
        figs.forEach((fig, i) => {
          if (i !== cur) fig.classList.remove("is-active", "is-leaving");
        });
        box.classList.remove("is-transitioning");
        changing = false;
        syncPlayback();
        ensureReady((cur + 1) % n).catch(() => {});
      };
      if (motion.matches) finish();
      else settleTimer = window.setTimeout(finish, FADE_TIME + 40);
    }
    function queueMeasure() {
      if (disposed) return;
      cancelAnimationFrame(measureFrame);
      measureFrame = requestAnimationFrame(reserveCaptionHeight);
    }
    function reserveCaptionHeight() {
      if (!caption.clientWidth) return;
      const measure = caption.cloneNode(true) as HTMLElement;
      measure.removeAttribute("id");
      measure.removeAttribute("aria-live");
      measure.classList.add("slide-measure");
      measure.setAttribute("aria-hidden", "true");
      measure.inert = true;
      measure.style.width = caption.clientWidth + "px";
      measure
        .querySelectorAll("[id]")
        .forEach((el) => el.removeAttribute("id"));
      measure.querySelectorAll("button").forEach((button) => {
        button.tabIndex = -1;
      });
      root.append(measure);
      let max = 0;
      for (const s of slides) {
        measure.querySelector(".slide-cat")!.textContent = s.cat;
        measure.querySelector(".slide-title>span:first-child")!.textContent =
          s.title;
        max = Math.max(max, measure.offsetHeight);
      }
      measure.remove();
      if (caption.style.minHeight !== max + "px")
        caption.style.minHeight = max + "px";
    }
    listen($("slide-prev"), "click", () => show(requested - 1, -1));
    listen($("slide-next"), "click", () => show(requested + 1, 1));
    listen(toggle, "click", () => {
      userPaused = !userPaused;
      renderToggle();
      syncPlayback();
    });
    listen(dots, "click", (event) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>("[data-slide]")
          : null;
      if (!button) return;
      const target = Number(button.dataset.slide);
      show(target, target < cur ? -1 : 1);
    });
    listen($("event-detail"), "click", () => {
      const s = slides[cur];
      showDialog(
        s.cat.toUpperCase(),
        s.title,
        `<p>${escapeHTML(s.text)}</p><img src="${s.src}" alt="${escapeHTML(s.alt)}">`,
      );
      syncPlayback();
    });
    listen(stage, "pointerenter", (event) => {
      if (event.pointerType === "mouse") {
        hover = true;
        syncPlayback();
      }
    });
    listen(stage, "pointerleave", (event) => {
      if (event.pointerType === "mouse") {
        hover = false;
        syncPlayback();
      }
    });
    listen(box, "focusin", (event) => {
      focus =
        event.target instanceof Element &&
        event.target.matches(":focus-visible");
      syncPlayback();
    });
    listen(box, "focusout", () =>
      queueMicrotask(() => {
        const active = document.activeElement;
        focus =
          !!active && box.contains(active) && active.matches(":focus-visible");
        syncPlayback();
      }),
    );
    listen(box, "keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        show(requested - 1, -1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        show(requested + 1, 1);
      } else if (event.key === "Home") {
        event.preventDefault();
        show(0, -1);
      } else if (event.key === "End") {
        event.preventDefault();
        show(n - 1, 1);
      }
    });
    listen(document, "visibilitychange", syncPlayback);
    listen(dialog, "close", syncPlayback);
    listen(frame, "pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      frame.setPointerCapture(event.pointerId);
      syncPlayback();
    });
    listen(frame, "pointerup", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x,
        dy = event.clientY - drag.y;
      drag = null;
      if (frame.hasPointerCapture(event.pointerId))
        frame.releasePointerCapture(event.pointerId);
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.25)
        show(requested + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
      else syncPlayback();
    });
    listen(frame, "pointercancel", () => {
      drag = null;
      syncPlayback();
    });
    listen(frame, "lostpointercapture", () => {
      if (drag) {
        drag = null;
        syncPlayback();
      }
    });
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          inView = entries[0].isIntersecting;
          syncPlayback();
        },
        { threshold: 0.1 },
      );
      observer.observe(box);
      cleanups.push(() => observer.disconnect());
    }
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(queueMeasure);
      observer.observe(caption);
      cleanups.push(() => observer.disconnect());
    } else listen(window, "resize", queueMeasure, { passive: true });
    document.fonts?.ready.then(queueMeasure);
    listen(motion, "change", syncPlayback);
    figs[0].classList.add("is-active");
    dotButtons[0].classList.add("is-current");
    updateCaption(0);
    renderToggle();
    queueMeasure();
    changing = true;
    syncPlayback();
    ensureReady(0)
      .catch(() => {})
      .finally(() => {
        if (requestId === 0) {
          changing = false;
          syncPlayback();
        }
      });
    slides.forEach((_, i) => ensureReady(i).catch(() => {}));
    cleanups.push(() => {
      requestId++;
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(measureFrame);
      clearTimeout(settleTimer);
      clearTimeout(captionTimer);
      caption.getAnimations().forEach((animation) => animation.cancel());
    });
  })();

  // Nội dung luôn hiển thị nếu trình duyệt thiếu observer hoặc người dùng giảm chuyển động.
  if ("IntersectionObserver" in window && !prefersReducedMotion.matches) {
    root.classList.add("home-motion-ready");
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-revealed");
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.08 },
    );
    root
      .querySelectorAll("[data-reveal]")
      .forEach((section) => revealObserver.observe(section));
    listen(root, "focusin", (event) => {
      if (event.target instanceof Element)
        event.target.closest("[data-reveal]")?.classList.add("is-revealed");
    });
    cleanups.push(() => {
      revealObserver.disconnect();
      root.classList.remove("home-motion-ready");
    });
  }

  return () => {
    disposed = true;
    controller.abort();
    cleanups.forEach((cleanup) => cleanup());
    if (dialog.open) dialog.close();
  };
}
