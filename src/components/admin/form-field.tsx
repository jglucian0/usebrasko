import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";

import { InfoTip } from "@/components/admin/info-tip";
import { cn } from "@/lib/utils";

/**
 * Campo de formulário do admin. O rótulo fica em UMA linha (nunca quebra o alinhamento de grids de campos),
 * explicações e exemplos vão como texto auxiliar abaixo do input, e prefixo/sufixo (R$, %, km, horas…) ficam dentro dele.
 * Use `items-start` no grid pai para campos com e sem texto auxiliar convivem alinhados.
 */
export function FormField({
  label,
  info,
  hint,
  error,
  prefix,
  suffix,
  className,
  children,
}: {
  label: string;
  /** Explicação curta: aparece num ⓘ ao lado do nome do campo. */
  info?: ReactNode;
  hint?: ReactNode;
  error?: string;
  prefix?: string;
  suffix?: string;
  className?: string;
  /** Um único input (ou select) do formulário. */
  children: ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const describedBy = hint || error ? hintId : undefined;

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <div className="flex min-w-0 items-center gap-1.5">
        <label htmlFor={id} title={label} className="truncate text-sm font-medium text-slate-700">
          {label}
        </label>
        {info ? <InfoTip label={`O que é: ${label}`}>{info}</InfoTip> : null}
      </div>
      <div className={cn("relative", prefix && "[&_input]:pl-10", suffix && "[&_input]:pr-14")}>
        {prefix ? (
          <span className="pointer-events-none absolute inset-y-0 left-3 z-10 flex items-center text-sm font-medium text-slate-400">
            {prefix}
          </span>
        ) : null}
        {isValidElement(children)
          ? cloneElement(children, { id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })
          : children}
        {suffix ? (
          <span className="pointer-events-none absolute inset-y-0 right-3 z-10 flex items-center text-sm font-medium text-slate-400">
            {suffix}
          </span>
        ) : null}
      </div>
      {error ? (
        <p id={hintId} role="alert" className="text-xs text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
