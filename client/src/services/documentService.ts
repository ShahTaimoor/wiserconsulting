import { adminCrud } from "./adminCrud";

export interface DocumentInput {
  title: string;
  content: string;
  country: string | null;
  visaCategory: string | null;
}

type Linked = { _id: string; name: string } | null;

export interface AdminDocument {
  _id: string;
  title: string;
  /** Only sent when one document is read, not in the list. */
  content?: string;
  country: Linked;
  visaCategory: Linked;
  updatedAt: string;
}

export const documentService = adminCrud<AdminDocument, DocumentInput>("documents");
