"use client";

import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/types";

interface Options<T> {
  /** Toast shown on success. Leave out for silent success. */
  success?: string;
  onSuccess?: (data: T) => void;
}

/**
 * Calls a server action and handles the boring parts:
 * a pending flag, an error toast, and per-field error messages.
 *
 *   const save = useAction(addMeasurementAction, { success: "Saved" });
 *   <Button disabled={save.pending} onClick={() => save.run(values)} />
 *   {save.fieldErrors.weight?.[0]}
 */
export function useAction<I, T>(action: (input: I) => Promise<ActionResult<T>>, options: Options<T> = {}) {
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    (input: I) =>
      new Promise<ActionResult<T>>((resolve) => {
        startTransition(async () => {
          let result: ActionResult<T>;
          try {
            result = await action(input);
          } catch {
            result = { ok: false, error: "Could not reach the server. Check your connection." };
          }
          if (result.ok) {
            setFieldErrors({});
            setError(null);
            if (options.success) toast.success(options.success);
            options.onSuccess?.(result.data);
          } else {
            setFieldErrors(result.fieldErrors ?? {});
            setError(result.error);
            toast.error(result.error);
          }
          resolve(result);
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [action, options.success, options.onSuccess],
  );

  return { run, pending, error, fieldErrors };
}
