"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Download, Upload } from "lucide-react";
import { API_URL, api, errorMessage, getToken } from "@/lib/api";
import { RequireAuth } from "@/components/guards";
import {
  Alert,
  buttonClass,
  inputClass,
  selectClass,
  Spinner,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import type { BusinessCsvImportOut, City } from "@/lib/types";

type CsvTab = "all" | "by-city";

export default function AdminBusinessCsvPage() {
  const [tab, setTab] = useState<CsvTab>("all");
  const [cities, setCities] = useState<City[]>([]);
  const [selectedCityId, setSelectedCityId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvBusy, setCsvBusy] = useState<
    "export" | "template" | "import" | null
  >(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    api<City[]>("/api/cities")
      .then((data) => {
        if (active) setCities(data);
      })
      .catch(() => {
        if (active) setCities([]);
      });
    return () => {
      active = false;
    };
  }, []);

  async function downloadCsv(path: string, filename: string) {
    const headers: Record<string, string> = { Accept: "text/csv" };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(`${API_URL}${path}`, {
      headers,
      cache: "no-store",
    });
    if (!response.ok) {
      let detail = `Unable to download ${filename}.`;
      try {
        const data = (await response.json()) as { detail?: unknown };
        if (typeof data.detail === "string") detail = data.detail;
      } catch {
        detail = `Unable to download ${filename}.`;
      }
      throw new Error(detail);
    }

    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function exportCsv(cityId?: number) {
    setError("");
    setNotice("");
    setImportErrors([]);
    setCsvBusy("export");
    try {
      const params = new URLSearchParams();
      if (cityId) params.set("city_id", String(cityId));
      const city = cityId
        ? cities.find((item) => item.id === cityId)
        : undefined;
      const filename = city ? `businesses-${city.slug}.csv` : "businesses.csv";
      const suffix = params.size ? `?${params.toString()}` : "";
      await downloadCsv(`/api/admin/businesses/export${suffix}`, filename);
      setNotice(
        city ? `CSV export downloaded for ${city.name}.` : "CSV export downloaded.",
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCsvBusy(null);
    }
  }

  async function downloadTemplate() {
    setError("");
    setNotice("");
    setImportErrors([]);
    setCsvBusy("template");
    try {
      await downloadCsv(
        "/api/admin/businesses/csv-template",
        "businesses-template.csv",
      );
      setNotice("CSV template downloaded.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCsvBusy(null);
    }
  }

  async function importCsv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csvFile) return;
    if (tab === "by-city" && !selectedCityId) {
      setError("Select a city before importing.");
      return;
    }

    setError("");
    setNotice("");
    setImportErrors([]);
    setCsvBusy("import");
    try {
      const formData = new FormData();
      formData.append("file", csvFile);
      const params = new URLSearchParams();
      if (tab === "by-city" && selectedCityId) {
        params.set("city_id", selectedCityId);
      }
      const suffix = params.size ? `?${params.toString()}` : "";
      const result = await api<BusinessCsvImportOut>(
        `/api/admin/businesses/import${suffix}`,
        { method: "POST", formData },
      );
      setImportErrors(result.errors);
      if (result.errors.length > 0) {
        setError(
          `${result.rows} row(s) checked. No changes were imported; fix the errors below and try again.`,
        );
        return;
      }
      setNotice(
        `Imported ${result.created} new listing(s) and updated ${result.updated} listing(s).`,
      );
      setCsvFile(null);
      const input = document.getElementById(
        "business-csv-file",
      ) as HTMLInputElement | null;
      if (input) input.value = "";
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCsvBusy(null);
    }
  }

  const selectedCity = cities.find(
    (city) => city.id === Number(selectedCityId),
  );
  const importDisabled =
    !csvFile || csvBusy !== null || (tab === "by-city" && !selectedCityId);

  return (
    <RequireAuth roles={["admin"]}>
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            CSV import and export
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Export all listings, export one city at a time, or import listings
            in bulk.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1">
          {(
            [
              { key: "all", label: "All listings" },
              { key: "by-city", label: "Per city" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setTab(item.key);
                setError("");
                setNotice("");
                setImportErrors([]);
              }}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                tab === item.key
                  ? "bg-white text-emerald-700 shadow-sm ring-1 ring-stone-200"
                  : "text-slate-500 hover:text-slate-800",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          {tab === "all" ? (
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  All listings CSV
                </h3>
                <p className="mt-1 max-w-3xl text-xs text-slate-500">
                  Export every listing, or import a CSV to create/update
                  listings. Rows with an existing ID or slug are updated.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={downloadTemplate}
                  disabled={csvBusy !== null}
                  className={buttonClass("secondary", "sm")}
                >
                  {csvBusy === "template" ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Template
                </button>
                <button
                  type="button"
                  onClick={() => exportCsv()}
                  disabled={csvBusy !== null}
                  className={buttonClass("primary", "sm")}
                >
                  {csvBusy === "export" ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Export CSV
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Per-city CSV
                  </h3>
                  <p className="mt-1 max-w-3xl text-xs text-slate-500">
                    Export listings for one selected city. Imports use the same
                    CSV format; set <code>city_slug</code> (or city name/ID)
                    per row.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadTemplate}
                  disabled={csvBusy !== null}
                  className={buttonClass("secondary", "sm")}
                >
                  {csvBusy === "template" ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Template
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <div>
                  <label
                    htmlFor="csv-city"
                    className="text-xs font-medium text-slate-600"
                  >
                    City
                  </label>
                  <select
                    id="csv-city"
                    value={selectedCityId}
                    onChange={(event) => setSelectedCityId(event.target.value)}
                    className={cn(selectClass, "mt-1")}
                  >
                    <option value="">Select a city</option>
                    {cities.map((city) => (
                      <option key={city.id} value={String(city.id)}>
                        {city.name}
                        {city.province ? `, ${city.province}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => exportCsv(Number(selectedCityId))}
                  disabled={!selectedCityId || csvBusy !== null}
                  className={buttonClass("primary", "sm")}
                >
                  {csvBusy === "export" ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Export {selectedCity ? selectedCity.name : "city"} CSV
                </button>
              </div>
            </div>
          )}

          <div className="mt-5 border-t border-stone-200 pt-5">
            <h4 className="text-sm font-semibold text-slate-900">Import CSV</h4>
            <p className="mt-1 text-xs text-slate-500">
              {tab === "by-city"
                ? "Selected city is applied to every imported row. If city columns are present, they must match the selected city."
                : "Rows with an existing ID or slug are updated; other rows are created as approved listings."}
            </p>
            <form
              onSubmit={importCsv}
              className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <label
                  htmlFor="business-csv-file"
                  className="text-xs font-medium text-slate-600"
                >
                  CSV file
                </label>
                <input
                  id="business-csv-file"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setCsvFile(event.target.files?.[0] ?? null)
                  }
                  className={cn(inputClass, "mt-1 py-2 text-xs")}
                />
              </div>
              <button
                type="submit"
                disabled={importDisabled}
                className={buttonClass("secondary", "sm")}
              >
                {csvBusy === "import" ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Import CSV
              </button>
            </form>
          </div>

          {importErrors.length > 0 ? (
            <ul className="mt-3 space-y-1 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
              {importErrors.map((message, index) => (
                <li key={`${index}-${message}`}>{message}</li>
              ))}
            </ul>
          ) : null}
        </div>

        {error ? <Alert>{error}</Alert> : null}
        {notice ? <Alert tone="success">{notice}</Alert> : null}
      </div>
    </RequireAuth>
  );
}
