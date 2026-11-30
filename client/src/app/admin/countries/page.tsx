"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { SheetPage, SheetTable, SheetMessage, SheetLoading, SheetButton, Thead, Th, Tr, Td, EmptyRow, Pill, sheetInput } from "@/components/admin/Sheet";
import { FormModal, FormField } from "@/components/admin/FormModal";
import { Combobox } from "@/components/admin/Combobox";
import { RowActions } from "@/components/admin/RowActions";
import { useAdminCrud } from "@/components/admin/useAdminCrud";
import { ConfirmDialog } from "@/components/tourist-visa/ConfirmDialog";
import { countryService, Country, CountryInput } from "@/services/countryService";
import isoCountries from "@/shared/tourist-visa/countries.json";

const emptyForm: CountryInput = { name: "", code: "", description: "", displayOrder: 0, isActive: true };
// Shown first in the dropdown (it lists 20 rows, so exactly these until the admin searches). Names must match countries.json.
const POPULAR = [
  "United Kingdom", "United States", "Canada", "Australia", "United Arab Emirates",
  "Saudi Arabia", "Qatar", "Türkiye", "Germany", "France",
  "Italy", "Spain", "Netherlands", "Switzerland", "Malaysia",
  "Thailand", "Singapore", "China", "Japan", "New Zealand",
];
const countryNames = [...POPULAR, ...isoCountries.map((c) => c.name).filter((name) => !POPULAR.includes(name))];

export default function AdminCountries() {
  const { items, loading, error, saving, save, toggle, remove } = useAdminCrud<Country, CountryInput>(countryService);
  const [form, setForm] = useState<CountryInput | null>(null); // null = dialog closed
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Country | null>(null);

  const open = (country?: Country) => {
    setEditingId(country?._id ?? null);
    setForm(country ? { name: country.name, code: country.code, description: country.description, displayOrder: country.displayOrder, isActive: country.isActive } : emptyForm);
  };
  const set = (patch: Partial<CountryInput>) => setForm((current) => current && { ...current, ...patch });

  // Picking a known country name also fills in its two-letter code.
  const setName = (name: string) => {
    const known = isoCountries.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    set(known ? { name, code: known.code } : { name });
  };

  const submit = async () => {
    if (form && (await save(editingId, form))) setForm(null);
  };

  if (loading) {
    return (
      <SheetPage title="Countries">
        <SheetLoading label="Loading countries..." />
      </SheetPage>
    );
  }

  return (
    <>
      <SheetPage
        title="Countries"
        subtitle="Countries you offer visas for."
        actions={
          <SheetButton tone="primary" onClick={() => open()} className="px-3 py-1.5">
            <Plus className="h-4 w-4" /> Add Country
          </SheetButton>
        }
      >
        {error && <SheetMessage>{error}</SheetMessage>}
        <SheetTable count={items.length} unit="countries">
          <Thead>
            <Th>Country</Th>
            <Th className="w-20">Code</Th>
            <Th>Description</Th>
            <Th className="w-20">Order</Th>
            <Th className="w-24">Status</Th>
            <Th className="w-44 text-center">Actions</Th>
          </Thead>
          <tbody>
            {items.length === 0 ? (
              <EmptyRow colSpan={6}>No countries yet. Click &quot;Add Country&quot; to create the first one.</EmptyRow>
            ) : (
              items.map((country, index) => (
                <Tr key={country._id} n={index + 1} muted={!country.isActive}>
                  <Td className="font-medium">{country.name}</Td>
                  <Td>{country.code || "-"}</Td>
                  <Td className="max-w-[320px]">
                    <span className="line-clamp-2 text-slate-600">{country.description || "-"}</span>
                  </Td>
                  <Td>{country.displayOrder}</Td>
                  <Td>{country.isActive ? <Pill tone="green">Active</Pill> : <Pill tone="gray">Hidden</Pill>}</Td>
                  <Td>
                    <RowActions
                      isActive={country.isActive}
                      disabled={saving}
                      onToggle={() => toggle(country._id, { isActive: !country.isActive })}
                      onEdit={() => open(country)}
                      onDelete={() => setDeleting(country)}
                    />
                  </Td>
                </Tr>
              ))
            )}
          </tbody>
        </SheetTable>
      </SheetPage>

      {form && (
        <FormModal title={editingId ? "Edit Country" : "Add Country"} saving={saving} onClose={() => setForm(null)} onSubmit={submit}>
          <FormField label="Country name">
            <Combobox label="Country name" placeholder="Search or type a country" required maxLength={100} limit={20} value={form.name} options={countryNames} onChange={setName} />
          </FormField>
          <FormField label="Code (2 letters)">
            <input className={sheetInput} maxLength={2} pattern="[A-Za-z]{2}" value={form.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} />
          </FormField>
          <FormField label="Description">
            <textarea className={sheetInput} rows={3} maxLength={1000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          </FormField>
          <FormField label="Display order">
            <input className={sheetInput} type="number" min={0} step={1} value={form.displayOrder} onChange={(e) => set({ displayOrder: Number(e.target.value) })} />
          </FormField>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} /> Active
          </label>
        </FormModal>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete country?"
        description={`"${deleting?.name}" will be permanently deleted.`}
        cancelLabel="Cancel"
        confirmLabel="Delete"
        tone="destructive"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) void remove(deleting._id);
          setDeleting(null);
        }}
      />
    </>
  );
}
