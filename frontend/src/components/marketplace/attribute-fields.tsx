"use client";

import { inputClass, labelClass, selectClass } from "@/components/ui";
import type { AttributeSpec } from "@/lib/marketplace";

type Props = {
  schema: AttributeSpec;
  value: Record<string, unknown>;
  onChange: (value: Record<string, unknown>) => void;
  path?: string;
};

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function AttributeFields({ schema, value, onChange, path = "attr" }: Props) {
  const properties = schema.properties ?? {};
  const entries = Object.entries(properties);
  if (entries.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        This category does not require extra structured attributes yet.
      </p>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {entries.map(([key, spec]) => {
        const id = `${path}-${key}`;
        const current = value[key];
        const label = spec.title || key.replaceAll("_", " ");
        const objectSpec = spec.type === "object";

        if (objectSpec) {
          const nested = objectValue(current);
          return (
            <fieldset key={key} className="sm:col-span-2 rounded-xl border border-stone-200 p-4">
              <legend className="px-1 text-sm font-semibold text-slate-800">{label}</legend>
              {spec.description ? (
                <p className="mb-3 text-xs text-slate-500">{spec.description}</p>
              ) : null}
              <AttributeFields
                schema={spec}
                value={nested}
                onChange={(next) => onChange({ ...value, [key]: next })}
                path={`${id}-nested`}
              />
            </fieldset>
          );
        }

        if (spec.type === "boolean") {
          return (
            <label key={key} className="flex items-center gap-3 rounded-xl border border-stone-200 px-4 py-3 text-sm text-slate-700">
              <input
                id={id}
                type="checkbox"
                checked={current === true}
                onChange={(event) => onChange({ ...value, [key]: event.target.checked })}
                className="h-4 w-4 rounded border-stone-300 text-emerald-600"
              />
              <span>
                <span className="block font-medium">{label}</span>
                {spec.description ? (
                  <span className="block text-xs text-slate-500">{spec.description}</span>
                ) : null}
              </span>
            </label>
          );
        }

        if (spec.type === "array") {
          const options = spec.items?.enum;
          if (options) {
            const selected = Array.isArray(current) ? current.map(String) : [];
            return (
              <fieldset key={key} className="sm:col-span-2">
                <legend className={labelClass}>{label}</legend>
                {spec.description ? (
                  <p className="mb-2 text-xs text-slate-500">{spec.description}</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {options.map((option) => {
                    const optionValue = String(option);
                    const checked = selected.includes(optionValue);
                    return (
                      <label
                        key={optionValue}
                        className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(event) => {
                            const next = event.target.checked
                              ? [...selected, optionValue]
                              : selected.filter((item) => item !== optionValue);
                            onChange({ ...value, [key]: next });
                          }}
                          className="h-3.5 w-3.5 rounded border-stone-300 text-emerald-600"
                        />
                        {optionValue}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          }
          const text = Array.isArray(current) ? current.join(", ") : "";
          return (
            <div key={key}>
              <label htmlFor={id} className={labelClass}>
                {label}
              </label>
              <input
                id={id}
                value={text}
                onChange={(event) =>
                  onChange({
                    ...value,
                    [key]: event.target.value
                      .split(",")
                      .map((item) => item.trim())
                      .filter(Boolean),
                  })
                }
                className={inputClass}
                placeholder="Separate items with commas"
              />
              {spec.description ? (
                <p className="mt-1.5 text-xs text-slate-500">{spec.description}</p>
              ) : null}
            </div>
          );
        }

        if (spec.type === "number" || spec.type === "integer") {
          return (
            <div key={key}>
              <label htmlFor={id} className={labelClass}>
                {label}
              </label>
              <input
                id={id}
                type="number"
                min={spec.minimum}
                max={spec.maximum}
                step={spec.type === "integer" ? 1 : "any"}
                value={typeof current === "number" ? current : ""}
                onChange={(event) =>
                  onChange({
                    ...value,
                    [key]:
                      event.target.value === ""
                        ? undefined
                        : Number(event.target.value),
                  })
                }
                className={inputClass}
              />
              {spec.description ? (
                <p className="mt-1.5 text-xs text-slate-500">{spec.description}</p>
              ) : null}
            </div>
          );
        }

        if (spec.enum) {
          return (
            <div key={key}>
              <label htmlFor={id} className={labelClass}>
                {label}
              </label>
              <select
                id={id}
                value={typeof current === "string" ? current : ""}
                onChange={(event) =>
                  onChange({
                    ...value,
                    [key]: event.target.value || undefined,
                  })
                }
                className={selectClass}
              >
                <option value="">Select…</option>
                {spec.enum.map((option) => (
                  <option key={String(option)} value={String(option)}>
                    {String(option)}
                  </option>
                ))}
              </select>
              {spec.description ? (
                <p className="mt-1.5 text-xs text-slate-500">{spec.description}</p>
              ) : null}
            </div>
          );
        }

        return (
          <div key={key}>
            <label htmlFor={id} className={labelClass}>
              {label}
            </label>
            <input
              id={id}
              value={typeof current === "string" ? current : ""}
              onChange={(event) =>
                onChange({ ...value, [key]: event.target.value || undefined })
              }
              className={inputClass}
              placeholder={spec.description || label}
            />
            {spec.description ? (
              <p className="mt-1.5 text-xs text-slate-500">{spec.description}</p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
