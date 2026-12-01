"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FileText, Plus, Search } from "lucide-react";
import { SheetPage, SheetMessage, SheetLoading, SheetButton, Pill, sheetInput } from "@/components/admin/Sheet";
import { FormModal, FormField } from "@/components/admin/FormModal";
import { DocumentCard } from "@/components/admin/DocumentCard";
import { ViewModal } from "@/components/admin/ViewModal";
import { useAdminCrud } from "@/components/admin/useAdminCrud";
import { ConfirmDialog } from "@/components/tourist-visa/ConfirmDialog";
import { countryService, Country, CountryInput } from "@/services/countryService";
import { visaCategoryService, VisaCategory, VisaCategoryInput } from "@/services/visaCategoryService";
import { documentService, AdminDocument, DocumentInput } from "@/services/documentService";

const emptyForm: DocumentInput = { title: "", content: "", country: null, visaCategory: null };

export default function AdminDocuments() {
  const { items, loading, error, saving, save, remove } = useAdminCrud<AdminDocument, DocumentInput>(documentService);
  const countries = useAdminCrud<Country, CountryInput>(countryService);
  const categories = useAdminCrud<VisaCategory, VisaCategoryInput>(visaCategoryService);
  const [search, setSearch] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [form, setForm] = useState<DocumentInput | null>(null); // null = dialog closed
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<AdminDocument | null>(null);
  const [deleting, setDeleting] = useState<AdminDocument | null>(null);

  const query = search.trim().toLowerCase();
  const rows = items.filter((item) => item.title.toLowerCase().includes(query) && (!countryFilter || item.country?._id === countryFilter));
  const set = (patch: Partial<DocumentInput>) => setForm((current) => current && { ...current, ...patch });

  // The list has no text, so the full document is read before it is shown or edited.
  const read = async (id: string, then: (document: AdminDocument) => void) => {
    try {
      then(await documentService.get(id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open the document");
    }
  };

  const openNew = () => {
    setEditingId(null);
    setForm(emptyForm);
  };
  const openEdit = (id: string) =>
    read(id, (document) => {
      setEditingId(id);
      setForm({ title: document.title, content: document.content ?? "", country: document.country?._id ?? null, visaCategory: document.visaCategory?._id ?? null });
    });

  const submit = async () => {
    if (form && (await save(editingId, form))) setForm(null);
  };

  const categoryChoices = categories.items.filter((category) => !form?.country || category.country?._id === form.country);

  if (loading) {
    return (
      <SheetPage title="Documents">
        <SheetLoading label="Loading documents..." />
      </SheetPage>
    );
  }

  const loadError = error || countries.error || categories.error;

  return (
    <>
      <SheetPage
        title="Documents"
        subtitle="Write and keep your own documents."
        actions={
          <SheetButton tone="primary" onClick={openNew} className="px-3 py-1.5">
            <Plus className="h-4 w-4" /> New Document
          </SheetButton>
        }
      >
        {loadError && <SheetMessage>{loadError}</SheetMessage>}
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input aria-label="Search by title" className={`${sheetInput} w-full !pl-9`} placeholder="Search by title" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select aria-label="Filter by country" className={sheetInput} value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)}>
            <option value="">All countries</option>
            {countries.items.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
          <Pill tone="gray">
            {rows.length} of {items.length}
          </Pill>
        </div>

        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-slate-200 px-4 py-14 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <FileText className="h-7 w-7" />
            </span>
            <p className="text-base font-semibold text-slate-800">{items.length === 0 ? "No documents yet" : "No document matches"}</p>
            <p className="max-w-sm text-sm text-slate-500">{items.length === 0 ? "Write your first document. You can read, edit or delete it any time." : "Try another title or country."}</p>
            {items.length === 0 && (
              <SheetButton tone="success" onClick={openNew} className="px-4 py-2 text-sm">
                <Plus className="h-4 w-4" /> Create first document
              </SheetButton>
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((document) => (
              <DocumentCard
                key={document._id}
                document={document}
                disabled={saving}
                onView={() => read(document._id, setViewing)}
                onEdit={() => openEdit(document._id)}
                onDelete={() => setDeleting(document)}
              />
            ))}
          </div>
        )}
      </SheetPage>

      {form && (
        <FormModal wide title={editingId ? "Edit Document" : "New Document"} saving={saving} onClose={() => setForm(null)} onSubmit={submit}>
          <FormField label="Title">
            <input className={sheetInput} required maxLength={200} value={form.title} onChange={(e) => set({ title: e.target.value })} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Country (optional)">
              <select className={sheetInput} value={form.country ?? ""} onChange={(e) => set({ country: e.target.value || null, visaCategory: null })}>
                <option value="">None</option>
                {countries.items.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Visa category (optional)">
              <select
                className={sheetInput}
                value={form.visaCategory ?? ""}
                onChange={(e) => {
                  const category = categories.items.find((item) => item._id === e.target.value);
                  set({ visaCategory: category?._id ?? null, ...(category?.country ? { country: category.country._id } : {}) });
                }}
              >
                <option value="">None</option>
                {categoryChoices.map((c) => (
                  <option key={c._id} value={c._id}>
                    {form.country ? c.name : `${c.name} (${c.country?.name ?? "-"})`}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <FormField label="Text">
            <textarea className={`${sheetInput} min-h-[40vh] font-normal leading-relaxed`} maxLength={30000} value={form.content} onChange={(e) => set({ content: e.target.value })} />
          </FormField>
        </FormModal>
      )}

      {viewing && (
        <ViewModal title={viewing.title} subtitle={[viewing.country?.name, viewing.visaCategory?.name].filter(Boolean).join(" / ")} onClose={() => setViewing(null)}>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">{viewing.content || "This document has no text yet."}</p>
        </ViewModal>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete document?"
        description={`"${deleting?.title}" will be permanently deleted.`}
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
