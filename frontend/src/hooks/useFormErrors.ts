import { ApiError } from "../services/api/httpClient";
import type { beginOperation } from "../utils/notifications";
import { notifyOperationFailure } from "../utils/operationFeedback";
import { useLayoutEffect, useState, useRef, type FormEvent } from "react";

export type FieldErrors = Record<string, string[]>;

export function useFormErrors(validate: (data: FormData) => FieldErrors) {
  const element = useRef<HTMLFormElement>(null);
  const focusField = useRef<string>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState(false);

  useLayoutEffect(() => {
    const name = focusField.current;
    focusField.current = null;
    if (!name) return;
    const control = element.current?.elements.namedItem(name);
    if (control instanceof HTMLElement) control.focus();
  }, [errors]);

  function check(form: HTMLFormElement) {
    element.current = form;
    const next = validate(new FormData(form));
    setSubmitted(true);
    setErrors(next);
    const first = Object.keys(next).find((key) => next[key].length);
    focusField.current = first ?? null;
    return !first;
  }

  function onChange(e: FormEvent<HTMLFormElement>) {
    if (submitted) setErrors(validate(new FormData(e.currentTarget)));
  }

  function applyError(error: unknown, action = "lưu thay đổi", operation?: ReturnType<typeof beginOperation>) {
    if (!(error instanceof ApiError) || error.errors.length === 0) {
      notifyOperationFailure(error, action, { operation });
      return;
    }
    const next: FieldErrors = {};
    const fieldNames = new Set(
      Array.from(element.current?.elements ?? [], (control) =>
        control.getAttribute("name"),
      ),
    );
    const summarize = error.code === 4310 || error.code === 4311;
    const shownInline = error.errors.filter(({ field, message }) => {
      if (summarize) {
        (next._form ??= []).push(message.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$3/$2/$1"));
        return true;
      }
      if (!fieldNames.has(field)) return false;
      (next[field] ??= []).push(message);
      return true;
    });
    focusField.current = Object.keys(next).find((key) => key !== "_form") ?? null;
    setErrors(next);
    notifyOperationFailure(error, action, { operation, shownInline });
  }

  function reset() {
    setErrors({});
    setSubmitted(false);
  }

  function props(name: string) {
    return {
      "aria-invalid": !!errors[name]?.length,
      "aria-describedby": errors[name]?.length ? `${name}-error` : undefined,
    };
  }
  return { applyError, setErrors, errors, check, onChange, reset, props };
}
