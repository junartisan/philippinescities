"use client";

import { useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { inputClass } from "@/components/ui";
import { cn } from "@/lib/utils";

export type SearchableOption = {
  value: string;
  label: string;
  hint?: string;
};

export function SearchableSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  emptyLabel = "No matches found",
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  placeholder?: string;
  disabled?: boolean;
  emptyLabel?: string;
}) {
  const selected = options.find((option) => option.value === value) ?? null;
  const [text, setText] = useState(selected?.label ?? "");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const term = text.trim().toLowerCase();
    if (!term || term === selected?.label.toLowerCase()) return options;
    return options.filter((option) => {
      const haystack = `${option.label} ${option.hint ?? ""}`.toLowerCase();
      return haystack.includes(term);
    });
  }, [options, text, selected]);

  const activeIndex =
    filtered.length === 0
      ? -1
      : Math.min(Math.max(highlight, 0), filtered.length - 1);

  function commit(option: SearchableOption) {
    onChange(option.value);
    setText(option.label);
    setOpen(false);
  }

  function handleTextChange(next: string) {
    setText(next);
    setOpen(true);
    setHighlight(0);
    if (selected && next !== selected.label) onChange("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setHighlight((current) =>
        filtered.length === 0 ? 0 : Math.min(current + 1, filtered.length - 1),
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setHighlight((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      if (open && activeIndex >= 0) {
        event.preventDefault();
        commit(filtered[activeIndex]);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setOpen(false);
      if (!selected) setText("");
    }
  }

  const listboxId = `${id}-listbox`;

  return (
    <div ref={containerRef} className="relative" onBlur={handleBlur}>
      <div className="relative">
        <input
          id={id}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          autoComplete="off"
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(event) => handleTextChange(event.target.value)}
          onFocus={(event) => {
            setOpen(true);
            setHighlight(0);
            event.target.select();
          }}
          onKeyDown={handleKeyDown}
          className={cn(inputClass, "pr-16")}
        />
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
          {selected ? (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setText("");
                setOpen(true);
                inputRef.current?.focus();
              }}
              className="rounded-full p-1 text-slate-400 hover:bg-stone-100 hover:text-slate-600"
              aria-label="Clear selection"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <ChevronDown className="h-4 w-4 text-slate-400" />
        </div>
      </div>

      {open && !disabled ? (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white p-1 shadow-lg"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-sm text-slate-500">{emptyLabel}</li>
          ) : (
            filtered.map((option, index) => (
              <li key={option.value} role="option" aria-selected={option.value === value}>
                <button
                  type="button"
                  onMouseEnter={() => setHighlight(index)}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    commit(option);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                    index === activeIndex
                      ? "bg-emerald-50 text-emerald-800"
                      : "text-slate-700 hover:bg-stone-100",
                    option.value === value ? "font-semibold" : "",
                  )}
                >
                  <span className="truncate">
                    {option.label}
                    {option.hint ? (
                      <span className="ml-1.5 text-xs font-normal text-slate-400">
                        {option.hint}
                      </span>
                    ) : null}
                  </span>
                  {option.value === value ? (
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : null}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
