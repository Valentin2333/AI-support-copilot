"use client";

import { type ChangeEvent, useId, useRef } from "react";
import { Tag } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { FieldError } from "@/components/ui/fields";
import { MetaItems } from "@/components/ui/meta-items";
import { StateIcon } from "@/components/ui/state-icon";
import {
  atLimitCopy,
  countLine,
  isReadType,
  limitsHelper,
  pickFiles,
  sampleKind,
} from "@/lib/attachments";
import { formatBytes } from "@/lib/format";
import type { AttachmentLimits, SampleDocument } from "@/lib/schemas";

export type Chosen =
  | { kind: "sample"; key: string; id: string; title: string }
  | { kind: "file"; key: string; file: File };

export const FILE_INPUT_ID = "test-email-files";
export const ATTACHMENTS_ERROR_ID = "test-email-attachments-error";

export function sampleCheckboxId(id: string): string {
  return `test-email-sample-${id}`;
}

export function chosenName(item: Chosen): string {
  return item.kind === "sample" ? item.title : item.file.name;
}

export function AttachmentPicker({
  limits,
  samples,
  demo,
  chosen,
  onChange,
  errors,
  onPickErrors,
}: {
  limits: AttachmentLimits;
  samples: SampleDocument[] | null;
  demo: boolean;
  chosen: Chosen[];
  onChange: (next: Chosen[]) => void;
  errors: string[];
  onPickErrors: (errors: string[]) => void;
}) {
  const helperId = useId();
  const sampleLimitId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const removeRefs = useRef(new Map<string, HTMLButtonElement>());
  const keySeed = useRef(0);
  const atLimit = chosen.length >= limits.max_files;
  const files = chosen.flatMap((item) => (item.kind === "file" ? [item.file] : []));
  const uploadedBytes = files.reduce((sum, file) => sum + file.size, 0);
  const list = samples && samples.length > 0 ? samples : null;

  function toggleSample(sample: SampleDocument, checked: boolean) {
    onPickErrors([]);
    if (checked) {
      if (atLimit) return;
      onChange([
        ...chosen,
        { kind: "sample", key: `sample:${sample.id}`, id: sample.id, title: sample.title },
      ]);
    } else {
      onChange(chosen.filter((item) => !(item.kind === "sample" && item.id === sample.id)));
    }
  }

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const picked = [...(event.target.files ?? [])];
    event.target.value = "";
    if (picked.length === 0) return;
    const { accepted, errors: problems } = pickFiles(
      picked.map((file) => ({ name: file.name, size: file.size, type: file.type })),
      { count: chosen.length, uploadedBytes },
      limits,
    );
    onPickErrors(problems);
    const added: Chosen[] = accepted.flatMap((index) => {
      const file = picked[index];
      keySeed.current += 1;
      return file ? [{ kind: "file" as const, key: `file:${keySeed.current}`, file }] : [];
    });
    if (added.length > 0) onChange([...chosen, ...added]);
  }

  function remove(index: number) {
    const next = chosen.filter((_, position) => position !== index);
    onPickErrors([]);
    onChange(next);
    const target = next[index] ?? next[index - 1];
    window.requestAnimationFrame(() => {
      if (target) removeRefs.current.get(target.key)?.focus();
      else if (fileInput.current) fileInput.current.focus();
      else if (list?.[0]) document.getElementById(sampleCheckboxId(list[0].id))?.focus();
    });
  }

  const describedBy = [helperId, errors.length > 0 ? ATTACHMENTS_ERROR_ID : null]
    .filter(Boolean)
    .join(" ");

  return (
    <fieldset
      aria-describedby={describedBy}
      data-testid="attachments"
      className="min-w-0 space-y-3"
    >
      <legend className="font-medium text-body text-fg">Attachments (optional)</legend>
      <p id={helperId} className="text-pretty text-small text-fg-secondary">
        {limitsHelper(limits, demo)}
      </p>
      {errors.length > 0 ? (
        <div id={ATTACHMENTS_ERROR_ID} data-testid="attachments-error" className="space-y-1">
          {errors.map((message) => (
            <FieldError key={message} id={`${ATTACHMENTS_ERROR_ID}-${errors.indexOf(message)}`}>
              {message}
            </FieldError>
          ))}
        </div>
      ) : null}

      {list ? (
        <fieldset
          aria-describedby={atLimit ? sampleLimitId : undefined}
          data-testid="sample-documents"
          className="min-w-0 space-y-2"
        >
          <legend className="pb-2 font-semibold text-fg text-small">Sample documents</legend>
          {atLimit ? (
            <p
              id={sampleLimitId}
              data-testid="sample-limit"
              className="flex items-start gap-1.5 text-fg-secondary text-small"
            >
              <StateIcon name="Info" size={16} className="mt-px shrink-0 text-info-icon" />
              {atLimitCopy(limits)}
            </p>
          ) : null}
          {list.map((sample) => {
            const id = sampleCheckboxId(sample.id);
            const checked = chosen.some((item) => item.kind === "sample" && item.id === sample.id);
            const unavailable = !checked && atLimit;
            return (
              <label
                key={sample.id}
                htmlFor={id}
                data-unavailable={unavailable || undefined}
                className={cn(
                  "flex min-h-6 items-start gap-2 rounded-md pointer-coarse:min-h-touch",
                  unavailable ? "cursor-not-allowed" : "cursor-pointer",
                )}
              >
                <input
                  id={id}
                  type="checkbox"
                  value={sample.id}
                  checked={checked}
                  disabled={unavailable}
                  aria-describedby={`${id}-description`}
                  onChange={(event) => toggleSample(sample, event.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-accent pointer-coarse:size-6"
                />
                <span className="min-w-0 space-y-0.5">
                  <span
                    className={cn(
                      "block font-medium text-body",
                      unavailable ? "text-fg-disabled" : "text-fg",
                    )}
                  >
                    {sample.title}
                  </span>
                  <span
                    id={`${id}-description`}
                    className={cn(
                      "block text-small",
                      unavailable ? "text-fg-disabled" : "text-fg-secondary",
                    )}
                  >
                    {sample.description}
                  </span>
                  <span
                    className={cn(
                      "block text-caption",
                      unavailable ? "text-fg-disabled" : "text-fg-tertiary",
                    )}
                  >
                    <MetaItems
                      items={[
                        { text: sample.filename, mono: true },
                        { text: sampleKind(sample.content_type) },
                      ]}
                    />
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
      ) : (
        <p className="text-small text-fg-tertiary">
          Sample documents could not be loaded. You can still create a test ticket without them.
        </p>
      )}

      {demo ? null : (
        <div className="min-w-0 space-y-1.5">
          <label htmlFor={FILE_INPUT_ID} className="block font-semibold text-fg text-small">
            Upload files
          </label>
          <input
            ref={fileInput}
            id={FILE_INPUT_ID}
            type="file"
            multiple
            disabled={atLimit}
            onChange={pick}
            aria-describedby={describedBy}
            className={cn(
              "block w-full min-w-0 text-fg-secondary text-small",
              "file:mr-3 file:h-control-sm file:cursor-pointer file:rounded-md file:border file:border-line-strong file:bg-muted file:px-2 file:font-medium file:text-fg file:text-small hover:file:bg-muted-hover",
              "disabled:file:cursor-not-allowed disabled:file:text-fg-disabled pointer-coarse:file:min-h-touch",
            )}
          />
        </div>
      )}

      {chosen.length > 0 ? (
        <div className="space-y-1.5">
          <ul
            aria-label="Chosen attachments"
            data-testid="chosen-attachments"
            className="divide-y divide-line"
          >
            {chosen.map((item, index) => {
              const name = chosenName(item);
              const unread = item.kind === "file" && !isReadType(item.file.type, limits);
              return (
                <li key={item.key} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2">
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 text-body text-fg wrap-anywhere">{name}</span>
                      {item.kind === "sample" ? (
                        <Tag>Sample</Tag>
                      ) : (
                        <span className="tabular text-small text-fg-secondary">
                          {formatBytes(item.file.size)}
                        </span>
                      )}
                    </span>
                    {unread ? (
                      <span className="flex items-start gap-1.5 text-small text-fg-secondary">
                        <StateIcon
                          name="Info"
                          size={16}
                          className="mt-px shrink-0 text-info-icon"
                        />
                        Not a PDF, PNG or JPEG, so it will be attached but not read.
                      </span>
                    ) : null}
                  </span>
                  <Button
                    className="-mt-1 self-start pointer-coarse:-mt-2"
                    ref={(element) => {
                      if (element) removeRefs.current.set(item.key, element);
                      else removeRefs.current.delete(item.key);
                    }}
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${name}`}
                    onClick={() => remove(index)}
                  >
                    Remove
                  </Button>
                </li>
              );
            })}
          </ul>
          <p data-testid="attachments-count" className="tabular text-fg-tertiary text-small">
            {countLine(chosen.length, uploadedBytes, files.length > 0, limits)}
          </p>
          {atLimit ? <p className="text-fg-secondary text-small">{atLimitCopy(limits)}</p> : null}
        </div>
      ) : null}
    </fieldset>
  );
}
