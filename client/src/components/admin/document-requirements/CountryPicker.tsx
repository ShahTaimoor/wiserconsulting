"use client";

import { useId, useState } from "react";
import { sheetInput } from "@/components/admin/Sheet";
import { getCountries } from "@/shared/tourist-visa/engine";
import { searchCountries } from "@/utils/documentRequirements";

const COUNTRIES = getCountries();

/** A country picked by typing part of its name or its two-letter code. `value` is the ISO code, "" for none. */
export function CountryPicker({ value, onChange, disabled }: { value: string; onChange: (code: string) => void; disabled?: boolean }) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null); // null = not typing: the chosen country is shown
  const [active, setActive] = useState(0);
  const chosen = COUNTRIES.find((country) => country.code === value);
  const open = typed !== null;
  const matches = open ? searchCountries(COUNTRIES, typed).slice(0, 50) : [];

  const choose = (code: string) => {
    onChange(code);
    setTyped(null);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return setTyped("");
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((n) => Math.max(0, Math.min(matches.length - 1, n + step)));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (matches[active]) choose(matches[active].code);
    } else if (event.key === "Escape") {
      setTyped(null);
    }
  };

  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        Country
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? `${id}-${matches[active].code}` : undefined}
        autoComplete="off"
        disabled={disabled}
        placeholder="Type a country name or code"
        value={typed ?? (chosen ? `${chosen.name} (${chosen.code})` : "")}
        onChange={(event) => {
          setTyped(event.target.value);
          setActive(0);
          if (value) onChange("");
        }}
        onFocus={(event) => event.target.select()}
        onClick={() => setTyped((current) => current ?? "")}
        onBlur={() => setTyped(null)}
        onKeyDown={onKeyDown}
        className={`${sheetInput} w-full`}
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label="Countries" className="absolute left-0 right-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-md border border-slate-300 bg-white py-1 shadow-lg">
          {matches.map((country, index) => (
            <li
              key={country.code}
              id={`${id}-${country.code}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(country.code)}
              className={`cursor-pointer px-3 py-1.5 text-sm ${index === active ? "bg-emerald-100 text-emerald-900" : "text-slate-800 hover:bg-slate-100"}`}
            >
              {country.name} <span className="text-slate-500">({country.code})</span>
            </li>
          ))}
          {matches.length === 0 && <li className="px-3 py-1.5 text-sm text-slate-500">No country matches.</li>}
        </ul>
      )}
    </div>
  );
}
