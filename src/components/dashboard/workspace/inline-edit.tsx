"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * Text shown in place with a pencil (Linktree-style). Clicking it swaps in a labelled input: Enter or leaving the
 * field saves into the draft, Esc cancels, and focus returns to the text button. An invalid value keeps the input
 * open with the error instead of being dropped.
 */
export function InlineEdit({
  id,
  label,
  value,
  placeholder,
  multiline,
  startEditing = false,
  validate,
  onCommit,
  className,
}: {
  /** The input's id; `${id}-value` and `${id}-error` are used too. */
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  /** Textarea: Shift+Enter adds a line break. */
  multiline?: boolean;
  /** Open in edit mode (a just-added element). The caller moves focus into it. */
  startEditing?: boolean;
  /** A Vietnamese message when `value` can't be saved, else null. */
  validate?: (value: string) => string | null;
  onCommit: (value: string) => void;
  className?: string;
}) {
  const [text, setText] = useState<string | null>(startEditing ? value : null);
  const [error, setError] = useState<string | null>(null);
  // Guards against the blur that follows Enter/Esc (or unmount) saving a second time.
  const editing = useRef(startEditing);
  const refocus = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (text === null && refocus.current) {
      refocus.current = false;
      button.current?.focus();
    }
  }, [text]);

  function open() {
    editing.current = true;
    setText(value);
  }
  function close(save: boolean, focusBack: boolean) {
    if (!editing.current || text === null) return;
    if (save) {
      const problem = validate?.(text) ?? null;
      if (problem) {
        setError(problem);
        return;
      }
      if (text !== value) onCommit(text);
    }
    editing.current = false;
    refocus.current = focusBack;
    setError(null);
    setText(null);
  }

  if (text === null)
    return (
      <button
        ref={button}
        type="button"
        aria-label={`Sửa ${label}`}
        aria-describedby={id + "-value"}
        onClick={open}
        className="group/inline flex max-w-full min-w-0 items-center gap-1.5 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default"
      >
        <span
          id={id + "-value"}
          className={cn(
            "truncate",
            !value && "text-muted-foreground italic",
            className,
          )}
        >
          {value || placeholder}
        </span>
        <Pencil
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground group-hover/inline:text-foreground group-disabled/inline:hidden"
        />
      </button>
    );

  const Field = multiline ? Textarea : Input;
  return (
    <div className="grid w-full min-w-0 gap-1">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <Field
        id={id}
        // A just-added element's input is focused by the caller once the picker dialog has let go of focus.
        autoFocus={!startEditing}
        rows={multiline ? 2 : undefined}
        value={text}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id + "-error" : undefined}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            close(true, true);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close(false, true);
          }
        }}
        onBlur={() => close(true, false)}
      />
      {error && (
        <p id={id + "-error"} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
