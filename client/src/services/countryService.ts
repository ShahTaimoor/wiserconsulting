import { adminCrud } from "./adminCrud";

export interface CountryInput {
  name: string;
  code: string;
  description: string;
  displayOrder: number;
  isActive: boolean;
}

export interface Country extends CountryInput {
  _id: string;
}

export const countryService = adminCrud<Country, CountryInput>("countries");
