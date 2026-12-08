"use client";

import { useMutation, useQuery } from "convex/react";
import { useId, useState, type FormEvent } from "react";
import { CATEGORIES, CATEGORY_LABELS, CONDITIONS, CONDITION_LABELS } from "@shared/categories";
import type { Category, Condition } from "@shared/categories";
import { addDays } from "@shared/dates";
import { cleanDescription, cleanName } from "@shared/text";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Field, Modal, useBusy } from "./feedback";

export function ToolFormDialog({
  open,
  toolId,
  initial,
  onClose,
}: {
  open: boolean;
  toolId?: Id<"tools">;
  initial?: {
    name: string;
    category: Category;
    condition: Condition;
    description: string;
  };
  onClose: () => void;
}) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const { pending, run } = useBusy();
  const nameId = useId();
  const categoryId = useId();
  const conditionId = useId();
  const descriptionId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState<Category>(initial?.category ?? "garden");
  const [condition, setCondition] = useState<Condition>(initial?.condition ?? "good");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!cleanName(name)) nextErrors.name = "Use 2 to 80 characters.";
    if (!cleanDescription(description)) nextErrors.description = "Add a short description, up to 500 characters.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    const ok = await run(
      "save-tool",
      async () => {
        if (toolId) {
          await update({ toolId, name, category, condition, description });
        } else {
          await create({ name, category, condition, description });
        }
      },
      toolId ? "Listing updated." : "Listing published.",
    );
    if (ok) onClose();
  }

  return (
    <Modal open={open} title={toolId ? "Edit listing" : "List a tool"} onClose={onClose}>
      <form onSubmit={onSubmit} className="grid gap-4">
        <Field id={nameId} label="Name" error={errors.name}>
          <input
            id={nameId}
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            minLength={2}
            maxLength={80}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? `${nameId}-error` : undefined}
          />
        </Field>
        <Field id={categoryId} label="Category">
          <select
            id={categoryId}
            className="input"
            value={category}
            onChange={(event) => setCategory(event.target.value as Category)}
          >
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {CATEGORY_LABELS[item]}
              </option>
            ))}
          </select>
        </Field>
        <Field id={conditionId} label="Condition">
          <select
            id={conditionId}
            className="input"
            value={condition}
            onChange={(event) => setCondition(event.target.value as Condition)}
          >
            {CONDITIONS.map((item) => (
              <option key={item} value={item}>
                {CONDITION_LABELS[item]}
              </option>
            ))}
          </select>
        </Field>
        <Field id={descriptionId} label="Description" error={errors.description}>
          <textarea
            id={descriptionId}
            className="input min-h-28"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            required
            minLength={4}
            maxLength={500}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? `${descriptionId}-error` : undefined}
          />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={pending !== null}>
            {pending ? "Saving…" : "Save listing"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function RequestDialog({
  open,
  toolId,
  toolName,
  onClose,
}: {
  open: boolean;
  toolId: Id<"tools"> | null;
  toolName: string;
  onClose: () => void;
}) {
  const calendar = useQuery(api.calendar.today);
  const requestLoan = useMutation(api.loans.requestLoan);
  const { pending, run } = useBusy();
  const startId = useId();
  const endId = useId();
  const today = calendar?.today ?? "";
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!toolId) return;
    const ok = await run(
      "request",
      async () => {
        await requestLoan({ toolId, startDate, endDate });
      },
      "Request sent to the lender.",
    );
    if (ok) onClose();
  }

  const suggestedEnd = startDate ? addDays(startDate, 2) : "";

  return (
    <Modal open={open} title={`Borrow ${toolName}`} onClose={onClose}>
      <form onSubmit={onSubmit} className="grid gap-4">
        <p className="text-sm leading-6 text-mist">
          Pick the days you need it. Dates are calendar days in {calendar?.timeZone ?? "UTC"}, and a
          loan can run up to 90 days.
        </p>
        <Field id={startId} label="Start date">
          <input
            id={startId}
            className="input"
            type="date"
            required
            min={today || undefined}
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </Field>
        <Field id={endId} label="End date">
          <input
            id={endId}
            className="input"
            type="date"
            required
            min={startDate || today || undefined}
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
          />
        </Field>
        {suggestedEnd ? (
          <button
            type="button"
            className="justify-self-start text-sm font-medium text-moss underline"
            onClick={() => setEndDate(suggestedEnd)}
          >
            Use {suggestedEnd}
          </button>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={pending !== null || !toolId}>
            {pending ? "Sending…" : "Send request"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
