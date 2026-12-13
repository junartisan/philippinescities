"use client";

import { inputClass } from "@/components/ui";
import { MAX_ADDITIONAL_MOBILE_NUMBERS, mobileInputDigits } from "@/lib/phone";

export function MobileNumberInput({
  id,
  value,
  onChange,
  placeholder = "917 123 4567",
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-medium text-slate-500">
        +63
      </span>
      <input
        id={id}
        type="tel"
        className={`${inputClass} pl-14`}
        value={value}
        onChange={(event) => onChange(mobileInputDigits(event.target.value))}
        placeholder={placeholder}
        autoComplete="tel-national"
        inputMode="numeric"
      />
    </div>
  );
}

export function AdditionalMobileNumbers({
  values,
  onChange,
  idPrefix = "additional-phone",
}: {
  values: string[];
  onChange: (values: string[]) => void;
  idPrefix?: string;
}) {
  function update(index: number, value: string) {
    onChange(values.map((item, itemIndex) => (itemIndex === index ? value : item)));
  }

  function remove(index: number) {
    onChange(values.filter((_, itemIndex) => itemIndex !== index));
  }

  return (
    <div className="sm:col-span-2 space-y-3 rounded-xl border border-stone-200 bg-stone-50/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-700">
            Additional mobile numbers
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Optional. Add up to {MAX_ADDITIONAL_MOBILE_NUMBERS} more numbers so
            customers can reach you.
          </p>
        </div>
        <button
          type="button"
          className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => onChange([...values, ""])}
          disabled={values.length >= MAX_ADDITIONAL_MOBILE_NUMBERS}
        >
          Add mobile number
        </button>
      </div>
      {values.length === 0 ? (
        <p className="text-xs text-slate-400">No additional numbers added.</p>
      ) : null}
      <div className="space-y-2">
        {values.map((value, index) => (
          <div key={`${idPrefix}-${index}`} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <MobileNumberInput
                id={`${idPrefix}-${index}`}
                value={value}
                onChange={(next) => update(index, next)}
              />
            </div>
            <button
              type="button"
              className="rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-500 transition hover:bg-white hover:text-rose-600"
              onClick={() => remove(index)}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
