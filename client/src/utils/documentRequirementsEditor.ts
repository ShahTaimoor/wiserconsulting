/**
 * The editor page's state, as a pure reducer: which revision is being looked at, the unsaved edits, and what may be done
 * now. The rules that keep two administrators apart:
 *  - every change is sent with `saved.revision`, and `saved` is replaced by what each answer returns;
 *  - a failure never touches the unsaved edits; after a conflict nothing more is sent until the page is reloaded.
 */

import { sameDraft, toEditorDraft, type ChecklistState, type EditorDraft, type Problem } from "./documentRequirements.ts";
import type { ChecklistDetail } from "@/services/documentRequirementsService";

export interface EditorState {
  status: "loading" | "ready" | "failed";
  saved: ChecklistDetail | null;
  draft: EditorDraft | null;
  /** The name of the request under way, or null. */
  busy: string | null;
  problem: Problem | null;
  notice: string | null;
  conflict: boolean;
}

export type EditorAction =
  | { type: "loading" }
  | { type: "loaded"; checklist: ChecklistDetail }
  | { type: "loadFailed"; problem: Problem }
  | { type: "edited"; change: (draft: EditorDraft) => EditorDraft }
  | { type: "started"; name: string }
  | { type: "succeeded"; checklist: ChecklistDetail; notice: string }
  | { type: "failed"; problem: Problem };

export const initialEditorState: EditorState = { status: "loading", saved: null, draft: null, busy: null, problem: null, notice: null, conflict: false };

const fresh = (checklist: ChecklistDetail, notice: string | null): EditorState => ({
  status: "ready",
  saved: checklist,
  draft: toEditorDraft(checklist.draft),
  busy: null,
  problem: null,
  notice,
  conflict: false,
});

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "loading":
      return initialEditorState;
    case "loaded":
      return fresh(action.checklist, null);
    case "loadFailed":
      return { ...initialEditorState, status: "failed", problem: action.problem };
    case "edited":
      // Nothing may change while a request is under way: its answer replaces the draft.
      if (!state.draft || state.busy || state.saved?.state === "archived") return state;
      return { ...state, draft: action.change(state.draft), notice: null };
    case "started":
      return { ...state, busy: action.name, problem: null, notice: null };
    case "succeeded":
      return fresh(action.checklist, action.notice);
    case "failed":
      return { ...state, busy: null, problem: action.problem, conflict: state.conflict || action.problem.kind === "conflict" };
    default:
      return state;
  }
}

export function isDirty(state: Pick<EditorState, "saved" | "draft">): boolean {
  return Boolean(state.saved && state.draft && !sameDraft(state.draft, toEditorDraft(state.saved.draft)));
}

export interface Allowed {
  edit: boolean;
  save: boolean;
  publish: boolean;
  unpublish: boolean;
  archive: boolean;
  restore: boolean;
  duplicate: boolean;
}

export function allowedActions(state: EditorState): Allowed {
  const checklist: ChecklistState | undefined = state.saved?.state;
  const ready = state.status === "ready" && !state.busy && checklist !== undefined;
  const open = ready && checklist !== "archived";
  // Anything but "save" works on the saved draft, and its answer replaces what is on the page: not while there are unsaved edits.
  const clean = ready && !state.conflict && !isDirty(state);
  return {
    edit: open,
    save: open && !state.conflict && isDirty(state),
    publish: clean && open,
    unpublish: clean && checklist === "published",
    archive: clean && open,
    restore: clean && checklist === "archived",
    duplicate: clean,
  };
}
