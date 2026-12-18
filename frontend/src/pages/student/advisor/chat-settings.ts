import type { AdvisorChatConfigResponse } from "../../../services/api/apiContract";
import type { AdvisorBridge } from "./bridge";
import { $, ico, updateSendButtonAvailability } from "./dom";
import { getAdvisorFailure } from "./feedback";

export function createAdvisorChatSettings(bridge: AdvisorBridge) {
  const settings = $("#advisorChatSettings");
  const model = $("#advisorModel");
  const modelName = $("#advisorModelName");
  const popover = $("#advisorModelPopover");
  const options = $("#advisorModelOptions");
  const think = $("#advisorThink");
  const reload = $("#advisorModelReload");
  const status = $("#advisorModelStatus");
  let config: AdvisorChatConfigResponse | undefined;
  let selection = "";
  let loading = false;
  let loadError = "";
  let busy = false;
  let thinkPreference: boolean | undefined;

  const selectedModel = () =>
    config?.models.find(({ name }) => name === selection);

  function getSelection() {
    const selected = selectedModel();
    if (busy || loading || loadError || !selected) return;
    return {
      model: selected.name,
      think: selected.supportsThinking && think.checked,
    };
  }

  function updateSend() {
    updateSendButtonAvailability(busy, Boolean(getSelection()));
  }

  function setOpen(open: boolean) {
    popover.hidden = !open;
    model.setAttribute("aria-expanded", String(open));
  }

  function renderOptions(models: AdvisorChatConfigResponse["models"]) {
    const buttons = models.map(({ name }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "advisor-model-option";
      button.dataset.model = name;
      const label = document.createElement("span");
      label.textContent = name;
      const check = document.createElement("span");
      check.className = "advisor-model-check";
      check.innerHTML = ico("check");
      button.append(label, check);
      button.addEventListener("click", () => {
        selection = name;
        render();
        setOpen(false);
        model.focus({ preventScroll: true });
      });
      return button;
    });
    options.replaceChildren(...buttons);
  }

  function render() {
    const selected = selectedModel();
    const unavailable = loading || !config || Boolean(loadError);
    model.disabled = busy;
    options.hidden = unavailable || !config?.models.length;
    for (const option of options.querySelectorAll("button")) {
      option.setAttribute("aria-pressed", String(option.dataset.model === selection));
    }
    think.disabled = busy || unavailable || !selected?.supportsThinking;
    think.checked =
      Boolean(selected?.supportsThinking) &&
      (thinkPreference ?? config?.thinkDefault ?? false);
    think.parentElement?.setAttribute(
      "title",
      selected && !selected.supportsThinking
        ? "Mô hình này không hỗ trợ chế độ suy nghĩ."
        : "",
    );
    reload.disabled = busy || loading || (!config && !loadError);
    updateSend();

    let caption = selected?.name ?? "Chọn mô hình";
    let message = loadError;
    if (loading || (!config && !loadError)) {
      caption = "Đang tải…";
      message = "Đang tải danh sách mô hình…";
    } else if (loadError) {
      caption = "Lỗi tải mô hình";
    } else if (config) {
      const { defaultModel, models } = config;
      if (!models.length) {
        caption = "Chưa có mô hình";
        message = "Chưa có mô hình nào khả dụng.";
      } else if (!models.some(({ name }) => name === defaultModel)) {
        message = `Mô hình mặc định (${defaultModel}) chưa khả dụng.`;
        if (!selected) message += " Hãy chọn mô hình để gửi.";
      }
    }
    modelName.textContent = caption;
    model.setAttribute("aria-label", `Mô hình: ${caption}`);
    model.title = caption;
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
  }

  async function load() {
    if (busy || loading) return;
    loading = true;
    loadError = "";
    render();
    try {
      const next = await bridge.request("chatConfig", undefined);
      if (!next.models.some(({ name }) => name === selection))
        selection =
          next.models.find(({ name }) => name === next.defaultModel)?.name ?? "";
      renderOptions(next.models);
      config = next;
    } catch (error) {
      loadError =
        getAdvisorFailure(error).code === 4605
          ? "Dịch vụ mô hình đang không khả dụng. Hãy thử tải lại."
          : "Chưa tải được danh sách mô hình. Hãy thử tải lại.";
    } finally {
      loading = false;
      render();
    }
  }

  function closeOnOutside(event: Event) {
    if (
      !popover.hidden &&
      event.target instanceof Node &&
      !settings.contains(event.target)
    )
      setOpen(false);
  }

  model.addEventListener("click", () => setOpen(popover.hidden));
  document.addEventListener("pointerdown", closeOnOutside);
  document.addEventListener("focusin", closeOnOutside);
  settings.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || popover.hidden) return;
    event.preventDefault();
    setOpen(false);
    model.focus({ preventScroll: true });
  });
  think.addEventListener("change", () => {
    thinkPreference = think.checked;
  });
  $("#prompt").addEventListener("input", updateSend);
  reload.addEventListener("click", () => void load());
  render();
  settings.hidden = false;

  return {
    load,
    setBusy(value: boolean) {
      busy = value;
      if (busy) setOpen(false);
      render();
    },
    getSelection,
  };
}
