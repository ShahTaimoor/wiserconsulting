import { adminCrud } from "./adminCrud";

export interface VisaCategoryInput {
  country: string;
  name: string;
  description: string;
  processingTime: string;
  fee: string;
  requirements: string[];
  displayOrder: number;
  isActive: boolean;
}

export interface VisaCategory extends Omit<VisaCategoryInput, "country"> {
  _id: string;
  country: { _id: string; name: string; code: string } | null;
}

export const visaCategoryService = adminCrud<VisaCategory, VisaCategoryInput>("visa-categories");
