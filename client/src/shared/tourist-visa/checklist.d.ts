// Canonical source: shared/tourist-visa/. Do not edit the copies; run
// `node scripts/sync-shared.js` after changing the canonical files.

import type { TouristVisaConfig } from './engine';

export type ChecklistFileType = 'pdf' | 'jpg' | 'png';
export type ChecklistRequired = 'required' | 'optional' | 'when';
export type ChecklistPreset = 'married' | 'has_children' | 'employed' | 'self_employed' | 'someone_pays';

export interface ChecklistGroup {
  key: string;
  label: string;
}

/** One document slot of a checklist. */
export interface ChecklistItem {
  /** The slot id: files are stored under it, so it is never renamed or used again. */
  key: string;
  questionId: string;
  number: string;
  label: string;
  help: string;
  fileLabel: string;
  required: ChecklistRequired;
  /** Any of these; empty means always on the applicant's list. */
  showWhen: ChecklistPreset[];
  /** Any of these; used only when `required` is 'when'. */
  requiredWhen: ChecklistPreset[];
  expiryNotice: { on: boolean; text: string };
  fileTypes: ChecklistFileType[];
  maxFiles: number;
  group: string | null;
  order: number;
  archived: boolean;
  system: boolean;
}

export interface Checklist {
  groups: ChecklistGroup[];
  items: ChecklistItem[];
}

export const DOCUMENTS_SECTION: string;
export const FILE_TYPES: ReadonlyArray<ChecklistFileType>;
export const SYSTEM_SLOTS: ReadonlyArray<string>;
export const REQUIRED_VALUES: ReadonlyArray<ChecklistRequired>;
export const PRESET_NAMES: ReadonlyArray<ChecklistPreset>;

/** The checklist of a form config: one item per FILE question. Throws for a document condition that is not a preset. */
export function checklistFromConfig(cfg: TouristVisaConfig): Checklist;

/** A new config with its FILE questions replaced by the checklist's items. A country overlay is not supported yet. */
export function composeConfig(base: TouristVisaConfig, checklist: Checklist, overlay?: null): TouristVisaConfig;
