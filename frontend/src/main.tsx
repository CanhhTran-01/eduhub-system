import { createRoot } from "react-dom/client";
import App from "./app/App";
import { AppProviders } from "./app/AppProviders";
import { PageErrorBoundary } from "./components/common/PageErrorBoundary";
import { logFrontendEvent } from "./utils/logger";
import { announce } from "./utils/notifications";
import "./styles/index.css";

function reportRuntimeFailure() {
  logFrontendEvent("runtime");
  announce("Hãy tải lại trang và kiểm tra trạng thái trước khi tiếp tục.", "error", "Giao diện gặp sự cố", {
    key: "frontend.runtimeFailure",
  });
}
window.addEventListener("error", reportRuntimeFailure);
window.addEventListener("unhandledrejection", reportRuntimeFailure);

createRoot(document.getElementById("root")!, {
  // Error boundary báo lỗi đã lọc và hiển thị nút phục hồi.
  onCaughtError: () => {},
  onUncaughtError: reportRuntimeFailure,
}).render(
  <PageErrorBoundary>
    <AppProviders>
      <App />
    </AppProviders>
  </PageErrorBoundary>,
);
