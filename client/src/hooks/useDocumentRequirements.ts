"use client";

/**
 * Loading and changing document checklists for the two admin pages. The rules are in utils/documentRequirements*.ts;
 * these hooks only connect them to the service.
 */

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAppDispatch } from "@/redux/hooks";
import { logout } from "@/redux/slices/auth/authSlice";
import {
  ChecklistApiError,
  documentRequirementsService as service,
  type ChecklistDetail,
  type ChecklistSummary,
  type HistoryRow,
  type VisaType,
} from "@/services/documentRequirementsService";
import { buildSavePayload, describeFailure, visaTypeKeyFrom, type Problem, type SavePayload } from "@/utils/documentRequirements";
import { editorReducer, initialEditorState, type EditorAction } from "@/utils/documentRequirementsEditor";

function readToken(): string {
  try {
    return localStorage.getItem("token") ?? "";
  } catch {
    return "";
  }
}

const toProblem = (error: unknown, sent?: SavePayload): Problem =>
  describeFailure(error instanceof ChecklistApiError ? error : { status: 500 }, sent);

export const checklistHref = (id: string) => `/admin/document-requirements/${encodeURIComponent(id)}`;

// ------------------------------------------------------------------ the list page

interface ListData {
  attempt: number;
  checklists: ChecklistSummary[];
  types: VisaType[];
  problem: Problem | null;
}

export function useChecklistList() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<ListData | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  useEffect(() => {
    let alive = true;
    const token = readToken();
    Promise.all([service.list(token), service.listVisaTypes(token)])
      .then(([checklists, types]) => {
        if (alive) setData({ attempt, checklists, types, problem: null });
      })
      .catch((error) => {
        if (!alive) return;
        const failed = toProblem(error);
        if (failed.kind === "signedOut") dispatch(logout());
        else setData({ attempt, checklists: [], types: [], problem: failed });
      });
    return () => {
      alive = false;
    };
  }, [attempt, dispatch]);

  const reload = useCallback(() => {
    setProblem(null);
    setAttempt((n) => n + 1);
  }, []);

  /** One change at a time; resolves true when it worked. */
  const run = async (work: (token: string) => Promise<void>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await work(readToken());
      return true;
    } catch (error) {
      setProblem(toProblem(error));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const open = (checklist: ChecklistDetail) => router.push(checklistHref(checklist.id));

  return {
    loading: data === null || data.attempt !== attempt,
    data,
    problem,
    busy,
    reload,
    create: (countryCode: string, visaTypeKey: string) => run(async (token) => open(await service.create(token, countryCode, visaTypeKey))),
    seedUk: () => run(async (token) => open((await service.seedUk(token)).checklist)),
    duplicate: (id: string, countryCode: string, visaTypeKey: string) =>
      run(async (token) => open(await service.duplicate(token, id, countryCode, visaTypeKey))),
    archive: (row: ChecklistSummary) => run(async (token) => {
      await service.archive(token, row.id, row.revision);
      reload();
    }),
    restore: (row: ChecklistSummary) => run(async (token) => {
      await service.restore(token, row.id, row.revision);
      reload();
    }),
    /** Adds a visa type (its key is made from the label); resolves to the key, or null. */
    addVisaType: async (label: string): Promise<string | null> => {
      let made: string | null = null;
      await run(async (token) => {
        const type = await service.createVisaType(token, visaTypeKeyFrom(label, (data?.types ?? []).map((t) => t.key)), label.trim());
        setData((current) => (current ? { ...current, types: [...current.types, type] } : current));
        made = type.key;
      });
      return made;
    },
  };
}

// ------------------------------------------------------------------ the editor page

export function useChecklistEditor(id: string) {
  const router = useRouter();
  const dispatchApp = useAppDispatch();
  const [state, dispatch] = useReducer(editorReducer, initialEditorState);
  const [attempt, setAttempt] = useState(0);
  const [types, setTypes] = useState<VisaType[]>([]);
  const running = useRef(false);

  useEffect(() => {
    let alive = true;
    const token = readToken();
    Promise.all([service.get(token, id), service.listVisaTypes(token)])
      .then(([checklist, list]) => {
        if (!alive) return;
        setTypes(list);
        dispatch({ type: "loaded", checklist });
      })
      .catch((error) => {
        if (!alive) return;
        const failed = toProblem(error);
        if (failed.kind === "signedOut") dispatchApp(logout());
        else dispatch({ type: "loadFailed", problem: failed });
      });
    return () => {
      alive = false;
    };
  }, [id, attempt, dispatchApp]);

  const reload = () => {
    dispatch({ type: "loading" });
    setAttempt((n) => n + 1);
  };

  /** One request at a time. A failure keeps the unsaved edits (a lost session too: nothing signs out from under them). */
  const run = async (name: string, work: (token: string, revision: number) => Promise<EditorAction>, sent?: SavePayload) => {
    if (running.current || !state.saved) return;
    running.current = true;
    dispatch({ type: "started", name });
    try {
      dispatch(await work(readToken(), state.saved.revision));
    } catch (error) {
      dispatch({ type: "failed", problem: toProblem(error, sent) });
    } finally {
      running.current = false;
    }
  };

  const done = (checklist: ChecklistDetail, notice: string): EditorAction => ({ type: "succeeded", checklist, notice });

  return {
    state,
    types,
    reload,
    edit: (change: Extract<EditorAction, { type: "edited" }>["change"]) => dispatch({ type: "edited", change }),
    save: () => {
      if (!state.saved || !state.draft) return;
      const payload = buildSavePayload(state.saved.revision, state.draft);
      void run("save", async (token) => done(await service.saveDraft(token, id, payload), "Draft saved."), payload);
    },
    publish: () => void run("publish", async (token, revision) => {
      const checklist = await service.publish(token, id, revision);
      return done(checklist, `Published as version ${checklist.publishedVersion}.`);
    }),
    unpublish: () => void run("unpublish", async (token, revision) => done(await service.unpublish(token, id, revision), "Unpublished. It is a draft again.")),
    archive: () => void run("archive", async (token, revision) => done(await service.archive(token, id, revision), "Archived.")),
    restore: () => void run("restore", async (token, revision) => done(await service.restore(token, id, revision), "Restored.")),
    duplicate: (countryCode: string, visaTypeKey: string) => void run("duplicate", async (token) => {
      const copy = await service.duplicate(token, id, countryCode, visaTypeKey);
      router.push(checklistHref(copy.id));
      return done(state.saved as ChecklistDetail, "Copied. Opening the new checklist.");
    }),
    addVisaType: async (label: string): Promise<string | null> => {
      try {
        const type = await service.createVisaType(readToken(), visaTypeKeyFrom(label, types.map((t) => t.key)), label.trim());
        setTypes((current) => [...current, type]);
        return type.key;
      } catch (error) {
        dispatch({ type: "failed", problem: toProblem(error) });
        return null;
      }
    },
  };
}

// ------------------------------------------------------------------ history

/** The change log of one checklist, asked for again whenever its revision moves. */
export function useChecklistHistory(id: string, revision: number) {
  const [result, setResult] = useState<{ revision: number; rows: HistoryRow[]; problem: Problem | null } | null>(null);

  useEffect(() => {
    let alive = true;
    service
      .history(readToken(), id)
      .then((rows) => alive && setResult({ revision, rows, problem: null }))
      .catch((error) => alive && setResult({ revision, rows: [], problem: toProblem(error) }));
    return () => {
      alive = false;
    };
  }, [id, revision]);

  return { loading: result === null || result.revision !== revision, rows: result?.rows ?? [], problem: result?.problem ?? null };
}
