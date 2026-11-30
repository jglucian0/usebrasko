"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { ActionFailure, ActionResult } from "@/actions/result";

import { showAdminToast } from "./admin-toaster";

export function actionErrorMessage(result: ActionFailure): string {
  const fieldMessage = Object.values(result.fieldErrors ?? {})
    .flat()
    .filter(Boolean)[0];
  return fieldMessage ? `${result.error} ${fieldMessage}` : result.error;
}

/** Executa uma Server Action, controla pending/erro e revalida a tela (router.refresh) em sucesso. */
export function useRunAction() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run<T>(action: () => Promise<ActionResult<T>>, onSuccess?: (data: T) => void, successMessage: string | null = "Alteração salva.") {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          setError(actionErrorMessage(result));
          showAdminToast(actionErrorMessage(result), "error");
          return;
        }
        onSuccess?.(result.data);
        router.refresh();
        if (successMessage) showAdminToast(successMessage);
      } catch {
        setError("Não foi possível concluir a ação. Tente novamente.");
        showAdminToast("Não foi possível concluir a ação. Tente novamente.", "error");
      }
    });
  }

  return { run, isPending, error, setError };
}
