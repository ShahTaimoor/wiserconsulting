"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Request failed");

/** Loading, saving and deleting for an admin list page. `service` must be a stable object (module level). */
export function useAdminCrud<Item extends { _id: string }, Input>(service: {
  getAll: () => Promise<Item[]>;
  create: (input: Input) => Promise<Item>;
  update: (id: string, input: Partial<Input>) => Promise<Item>;
  remove: (id: string) => Promise<void>;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    try {
      setItems(await service.getAll());
      setError("");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }, [service]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Runs one change, shows the result and reloads the list. Returns true when it worked. */
  const run = async (action: () => Promise<unknown>, success: string) => {
    setSaving(true);
    try {
      await action();
      toast.success(success);
      await reload();
      return true;
    } catch (err) {
      toast.error(messageOf(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  return {
    items,
    loading,
    error,
    saving,
    save: (id: string | null, input: Input) => run(() => (id ? service.update(id, input) : service.create(input)), "Saved"),
    toggle: (id: string, input: Partial<Input>) => run(() => service.update(id, input), "Updated"),
    remove: (id: string) => run(() => service.remove(id), "Deleted"),
  };
}
