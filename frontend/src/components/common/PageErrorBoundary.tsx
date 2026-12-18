import { Component, type ReactNode } from "react";
import { logFrontendEvent } from "../../utils/logger";

export class PageErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    logFrontendEvent("runtime");
  }

  render() {
    if (this.state.failed)
      return (
        <section className="card">
          <h2 role="alert">Không thể hiển thị trang</h2>
          <button className="btn" onClick={() => window.location.reload()}>
            Tải lại trang
          </button>
        </section>
      );
    return this.props.children;
  }
}
