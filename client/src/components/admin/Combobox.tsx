"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { sheetInput } from "@/components/admin/Sheet";

/**
 * A text field with a searchable list that opens right under it. Free text is still allowed.
 *
 * Usage:
 *   <Combobox label="Country name" value={name} options={["Canada", "China"]} onChange={setName} />
 */
export function Combobox({
  label,
  value,
  options,
  onChange,
  placeholder,
  required,
  maxLength,
  limit,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
  /** Most rows shown at once. Searching still looks through all the options. */
  limit?: number;
}) {
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [typing, setTyping] = useState(false);

  // The list is filtered only while the user is typing; reopening shows the start of the list, so another one can be picked.
  const search = value.trim().toLowerCase();
  // Names that start with the search come first, so a limit never hides them ("oman" gives Oman before Romania).
  const starts = (option: string) => option.toLowerCase().startsWith(search);
  const found = !typing || !search ? options : options.filter((option) => option.toLowerCase().includes(search)).sort((a, b) => Number(starts(b)) - Number(starts(a)));
  const matches = found.slice(0, limit);
  const showList = open && matches.length > 0;

  useEffect(() => {
    if (showList) listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, showList]);

  const show = () => {
    if (open) return;
    setTyping(false);
    setActive(Math.max(0, matches.indexOf(value)));
    setOpen(true);
  };

  const pick = (option: string) => {
    onChange(option);
    setOpen(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!showList) return show();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (current + step + matches.length) % matches.length);
    } else if (event.key === "Enter" && showList) {
      event.preventDefault(); // choose the highlighted row instead of submitting the form
      pick(matches[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="relative font-normal">
      <input
        role="combobox"
        aria-label={label}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        autoComplete="off"
        className={`${sheetInput} w-full pr-9`}
        value={value}
        placeholder={placeholder}
        required={required}
        maxLength={maxLength}
        onChange={(event) => {
          onChange(event.target.value);
          setActive(0);
          setTyping(true);
          setOpen(true);
        }}
        onFocus={show}
        onClick={show}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
      />
      <ChevronDown className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform ${showList ? "rotate-180" : ""}`} />
      {showList && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          // Keeps the focus in the input, and stops a surrounding <label> from passing the click on to it (which would reopen the list).
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => event.preventDefault()}
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
        >
          {matches.map((option, index) => (
            <li
              key={option}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option === value}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(option)}
              className={`flex cursor-pointer items-center justify-between rounded-md px-3 py-2 text-sm ${index === active ? "bg-emerald-50 text-emerald-800" : "text-slate-700"}`}
            >
              {option}
              {option === value && <Check className="h-4 w-4 text-emerald-600" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
