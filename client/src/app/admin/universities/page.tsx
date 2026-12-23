"use client";

import { useCallback, useEffect, useState } from "react";
import { GraduationCap, ListChecks } from "lucide-react";
import { CountryCount, universityService } from "@/services/universityService";
import { SheetLoading, SheetPage, SheetRetry } from "@/components/admin/Sheet";
import UniversityFinder from "@/components/admin/universities/UniversityFinder";
import UniversityList from "@/components/admin/universities/UniversityList";

type Tab = "find" | "list";

export default function AdminUniversities() {
  const [tab, setTab] = useState<Tab>("find");
  // The list tab is built when it is first opened, and both tabs then stay, so nothing typed or found is lost on switching.
  const [listOpened, setListOpened] = useState(false);
  const [version, setVersion] = useState(0);
  const [countries, setCountries] = useState<CountryCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      setError("No authentication token found - please log in again");
      setLoading(false);
      return;
    }
    try {
      setCountries(await universityService.countries(token));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load universities");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const changed = useCallback(() => {
    universityService.refresh();
    setVersion((value) => value + 1);
    load();
  }, [load]);

  const listTotal = countries.reduce((sum, c) => sum + c.ready, 0);

  const tabClass = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-t-lg border border-b-0 px-4 py-2 text-sm font-semibold transition ${
      active ? "border-slate-300 bg-white text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
    }`;

  return (
    <SheetPage title="University Finder" subtitle="Enter a student's FSc and English test marks to see which universities they can apply to, with or without a scholarship.">
      {error && <SheetRetry message={error} onRetry={load} />}
      <div className="mb-3 flex gap-1 border-b border-slate-300">
        <button type="button" className={tabClass(tab === "find")} onClick={() => setTab("find")}>
          <GraduationCap className="h-4 w-4" /> Find universities
        </button>
        <button type="button" className={tabClass(tab === "list")} onClick={() => {
          setTab("list");
          setListOpened(true);
        }}>
          <ListChecks className="h-4 w-4" /> University list ({listTotal.toLocaleString()})
        </button>
      </div>
      {loading ? (
        <SheetLoading />
      ) : (
        <>
          <div hidden={tab !== "find"}>
            <UniversityFinder countries={countries} />
          </div>
          {listOpened && (
            <div hidden={tab !== "list"}>
              <UniversityList countries={countries} version={version} onChanged={changed} />
            </div>
          )}
        </>
      )}
    </SheetPage>
  );
}
