"use client";

import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { FieldError, TextInput } from "@/components/ui/fields";
import {
  type CheckUnit,
  currentValue,
  FIELD_INPUT,
  type FieldValues,
  fieldInputError,
  isUsedField,
} from "@/lib/documents";
import type { UsedField } from "@/lib/schemas";

export type FormError = { field: string; text: string } | null;

export function CorrectionForm({
  id,
  unit,
  busy,
  apiError,
  orderNumberReprocess,
  onInput,
  onCancel,
  onSubmit,
}: {
  id: string;
  unit: CheckUnit;
  busy: boolean;
  apiError: FormError;
  orderNumberReprocess: boolean;
  onInput: () => void;
  onCancel: () => void;
  onSubmit: (values: FieldValues) => void;
}) {
  const baseId = useId();
  const reprocessId = `${baseId}-reprocess`;
  const pairNoteId = `${baseId}-pair-note`;
  const names = unit.fields.map((field) => field.name).filter(isUsedField);
  const [values, setValues] = useState<FieldValues>(() =>
    Object.fromEntries(unit.fields.map((field) => [field.name, currentValue(field)])),
  );
  const [errors, setErrors] = useState<Partial<Record<UsedField, string>>>({});
  const attempted = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const inputId = useCallback((name: string) => `${baseId}-${name}`, [baseId]);

  useEffect(() => {
    const input = formRef.current?.querySelector<HTMLInputElement>("input");
    input?.focus();
    input?.select();
  }, []);

  useEffect(() => {
    if (!apiError || !isUsedField(apiError.field)) return;
    setErrors((current) => ({ ...current, [apiError.field]: apiError.text }));
    const target = inputId(apiError.field);
    window.requestAnimationFrame(() => window.document.getElementById(target)?.focus());
  }, [apiError, inputId]);

  function validate(): Partial<Record<UsedField, string>> {
    const next: Partial<Record<UsedField, string>> = {};
    for (const name of names) {
      const message = fieldInputError(name, values[name] ?? "");
      if (message) next[name] = message;
    }
    return next;
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    attempted.current = true;
    const next = validate();
    setErrors(next);
    const firstInvalid = names.find((name) => next[name]);
    if (firstInvalid) {
      window.document.getElementById(inputId(firstInvalid))?.focus();
      return;
    }
    onSubmit(Object.fromEntries(names.map((name) => [name, (values[name] ?? "").trim()])));
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
    }
  }

  function update(name: UsedField, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
    onInput();
    if (errors[name] && !fieldInputError(name, value))
      setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function recheck(name: UsedField) {
    if (!attempted.current) return;
    setErrors((current) => ({
      ...current,
      [name]: fieldInputError(name, values[name] ?? "") ?? undefined,
    }));
  }

  const reprocessText = orderNumberReprocess
    ? "Saving reprocesses the ticket: the agent looks up the order and writes a new draft."
    : "If you change a value, saving reprocesses the ticket: the agent checks it again and writes a new draft.";

  const inputs = names.map((name) => (
    <CorrectionInput
      key={name}
      id={inputId(name)}
      name={name}
      value={values[name] ?? ""}
      error={errors[name] ?? null}
      showLabel={unit.kind === "pair"}
      extraDescribedBy={unit.kind === "pair" ? pairNoteId : undefined}
      onChange={(value) => update(name, value)}
      onBlur={() => recheck(name)}
      className="min-w-0 flex-1"
      inputClassName={name === "currency" && unit.kind === "pair" ? "@fields:w-24" : undefined}
    />
  ));

  return (
    <form
      id={id}
      ref={formRef}
      noValidate
      onSubmit={submit}
      onKeyDown={onKeyDown}
      aria-describedby={reprocessId}
      aria-label={
        unit.kind === "pair" ? undefined : FIELD_INPUT[names[0] ?? "order_number"].formLabel
      }
      data-testid="correction-form"
      className="max-w-auth space-y-2 pt-1"
    >
      {unit.kind === "pair" ? (
        <fieldset className="space-y-2">
          <legend className="font-medium text-body text-fg">Correct total and currency</legend>
          <div className="flex flex-col gap-2 @fields:flex-row @fields:items-start">{inputs}</div>
          <p id={pairNoteId} className="text-small text-fg-secondary">
            Saving records both values. A value you leave as it is counts as confirmed.
          </p>
        </fieldset>
      ) : (
        inputs
      )}
      <p id={reprocessId} className="text-small text-fg-secondary">
        {reprocessText}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" loading={busy}>
          Save correction
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const INPUT_PROPS: Record<UsedField, Record<string, string | number | boolean>> = {
  order_number: {
    type: "text",
    autoComplete: "off",
    spellCheck: false,
    maxLength: 16,
    className: "font-mono",
  },
  total_amount: { type: "text", inputMode: "decimal", autoComplete: "off", maxLength: 13 },
  currency: {
    type: "text",
    autoComplete: "off",
    autoCapitalize: "characters",
    spellCheck: false,
    maxLength: 3,
  },
  document_date: { type: "date" },
};

const SHORT_LABEL: Record<UsedField, string> = {
  order_number: "Order number",
  total_amount: "Total",
  currency: "Currency",
  document_date: "Document date",
};

function CorrectionInput({
  id,
  name,
  value,
  error,
  showLabel,
  extraDescribedBy,
  onChange,
  onBlur,
  className,
  inputClassName,
}: {
  id: string;
  name: UsedField;
  value: string;
  error: string | null;
  showLabel: boolean;
  extraDescribedBy?: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  className?: string;
  inputClassName?: string;
}) {
  const helperId = `${id}-helper`;
  const errorId = `${id}-error`;
  const { className: inputClass, ...props } = INPUT_PROPS[name];
  const describedBy = [error ? errorId : null, helperId, extraDescribedBy]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={id}
        className={cn("block text-fg", showLabel ? "text-small" : "font-medium text-body")}
      >
        {showLabel ? SHORT_LABEL[name] : FIELD_INPUT[name].formLabel}
      </label>
      <p id={helperId} className="text-pretty text-small text-fg-secondary">
        {FIELD_INPUT[name].helper}
      </p>
      <TextInput
        {...props}
        id={id}
        name={name}
        value={value}
        className={cn(typeof inputClass === "string" && inputClass, inputClassName)}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
}
