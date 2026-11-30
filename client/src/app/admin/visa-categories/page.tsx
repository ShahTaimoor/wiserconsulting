"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { SheetPage, SheetToolbar, SheetTable, SheetMessage, SheetLoading, SheetButton, Thead, Th, Tr, Td, EmptyRow, Pill, sheetInput } from "@/components/admin/Sheet";
import { FormModal, FormField } from "@/components/admin/FormModal";
import { RowActions } from "@/components/admin/RowActions";
import { useAdminCrud } from "@/components/admin/useAdminCrud";
import { ConfirmDialog } from "@/components/tourist-visa/ConfirmDialog";
import { countryService, Country, CountryInput } from "@/services/countryService";
import { visaCategoryService, VisaCategory, VisaCategoryInput } from "@/services/visaCategoryService";

const emptyForm: VisaCategoryInput = { country: "", name: "", description: "", processingTime: "", fee: "", requirements: [], displayOrder: 0, isActive: true };

export default function AdminVisaCategories() {
  const { items, loading, error, saving, save, toggle, remove } = useAdminCrud<VisaCategory, VisaCategoryInput>(visaCategoryService);
  const countries = useAdminCrud<Country, CountryInput>(countryService);
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState<VisaCategoryInput | null>(null); // null = dialog closed
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<VisaCategory | null>(null);

  const rows = filter ? items.filter((item) => item.country?._id === filter) : items;

  const open = (category?: VisaCategory) => {
    setEditingId(category?._id ?? null);
    setForm(
      category
        ? {
            country: category.country?._id ?? "",
            name: category.name,
            description: category.description,
            processingTime: category.processingTime,
            fee: category.fee,
            requirements: category.requirements,
            displayOrder: category.displayOrder,
            isActive: category.isActive,
          }
        : { ...emptyForm, country: filter },
    );
  };
  const set = (patch: Partial<VisaCategoryInput>) => setForm((current) => current && { ...current, ...patch });

  const submit = async () => {
    if (!form) return;
    // The textarea keeps empty lines while typing; they are dropped when saving.
    const requirements = form.requirements.map((line) => line.trim()).filter(Boolean);
    if (await save(editingId, { ...form, requirements })) setForm(null);
  };

  if (loading || countries.loading) {
    return (
      <SheetPage title="Visa Categories">
        <SheetLoading label="Loading visa categories..." />
      </SheetPage>
    );
  }

  return (
    <>
      <SheetPage
        title="Visa Categories"
        subtitle="The visa types offered for each country."
        actions={
          <SheetButton tone="primary" onClick={() => open()} disabled={countries.items.length === 0} className="px-3 py-1.5">
            <Plus className="h-4 w-4" /> Add Category
          </SheetButton>
        }
      >
        {(error || countries.error) && <SheetMessage>{error || countries.error}</SheetMessage>}
        {countries.items.length === 0 && !countries.error && (
          <SheetMessage kind="info">
            Add a country first on the <Link href="/admin/countries" className="font-semibold underline">Countries</Link> page.
          </SheetMessage>
        )}
        <SheetToolbar>
          <select aria-label="Filter by country" className={sheetInput} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All countries</option>
            {countries.items.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </SheetToolbar>
        <SheetTable count={rows.length} unit="categories" toolbar>
          <Thead>
            <Th>Category</Th>
            <Th>Country</Th>
            <Th>Processing time</Th>
            <Th>Fee</Th>
            <Th className="w-28">Requirements</Th>
            <Th className="w-24">Status</Th>
            <Th className="w-44 text-center">Actions</Th>
          </Thead>
          <tbody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={7}>No visa categories yet.</EmptyRow>
            ) : (
              rows.map((category, index) => (
                <Tr key={category._id} n={index + 1} muted={!category.isActive}>
                  <Td className="font-medium">{category.name}</Td>
                  <Td>{category.country?.name ?? "-"}</Td>
                  <Td>{category.processingTime || "-"}</Td>
                  <Td>{category.fee || "-"}</Td>
                  <Td>{category.requirements.length}</Td>
                  <Td>{category.isActive ? <Pill tone="green">Active</Pill> : <Pill tone="gray">Hidden</Pill>}</Td>
                  <Td>
                    <RowActions
                      isActive={category.isActive}
                      disabled={saving}
                      onToggle={() => toggle(category._id, { isActive: !category.isActive })}
                      onEdit={() => open(category)}
                      onDelete={() => setDeleting(category)}
                    />
                  </Td>
                </Tr>
              ))
            )}
          </tbody>
        </SheetTable>
      </SheetPage>

      {form && (
        <FormModal title={editingId ? "Edit Visa Category" : "Add Visa Category"} saving={saving} onClose={() => setForm(null)} onSubmit={submit}>
          <FormField label="Country">
            <select className={sheetInput} required value={form.country} onChange={(e) => set({ country: e.target.value })}>
              <option value="">Choose a country</option>
              {countries.items.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Category name">
            <input className={sheetInput} required maxLength={150} placeholder="e.g. Visit Visa" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </FormField>
          <FormField label="Description">
            <textarea className={sheetInput} rows={3} maxLength={2000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          </FormField>
          <FormField label="Processing time">
            <input className={sheetInput} maxLength={100} placeholder="e.g. 3 weeks" value={form.processingTime} onChange={(e) => set({ processingTime: e.target.value })} />
          </FormField>
          <FormField label="Fee">
            <input className={sheetInput} maxLength={100} placeholder="e.g. GBP 127" value={form.fee} onChange={(e) => set({ fee: e.target.value })} />
          </FormField>
          <FormField label="Requirements (one per line)">
            <textarea className={sheetInput} rows={4} value={form.requirements.join("\n")} onChange={(e) => set({ requirements: e.target.value.split("\n") })} />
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
        title="Delete visa category?"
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
