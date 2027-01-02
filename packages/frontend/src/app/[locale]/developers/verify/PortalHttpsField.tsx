'use client';

import { cn } from 'cn';
import { forwardRef, useId, type ComponentProps, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface PortalHttpsFieldProps extends ComponentProps<'input'> {
  /** 入力欄のラベル。 */
  label: ReactNode;
  /** 入力の説明。指定時は aria-describedby で関連付ける。 */
  description?: ReactNode;
  /** 入力エラー。指定時は aria-invalid と aria-describedby を設定する。 */
  error?: ReactNode;
}

/**
 * `https://` を静的な prefix として表示する入力欄。
 *
 * - prefix は読み上げ対象外の別要素に置き、入力値には含めない。
 * - 値の変換、readOnly / disabled、検証、payload は利用元の責務。
 * - ref は実際の input 要素へ渡る。
 */
export const PortalHttpsField = forwardRef<HTMLInputElement, PortalHttpsFieldProps>(
  function PortalHttpsField(
    {
      label,
      description,
      error,
      id,
      className,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
      ...inputProps
    },
    ref,
  ) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const descriptionId = `${inputId}-description`;
    const errorId = `${inputId}-error`;

    const describedByParts = [
      ariaDescribedBy,
      description ? descriptionId : undefined,
      error ? errorId : undefined,
    ].filter(Boolean);
    const describedBy = describedByParts.length > 0 ? describedByParts.join(' ') : undefined;

    return (
      <div className="flex min-w-0 flex-col gap-2">
        <Label htmlFor={inputId}>{label}</Label>
        <div className="relative min-w-0">
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 left-0 flex w-[4.5rem] select-none items-center justify-center rounded-l-md border-r border-input bg-muted text-sm text-muted-foreground',
              inputProps.disabled && 'opacity-50',
            )}
          >
            https://
          </span>
          <Input
            ref={ref}
            id={inputId}
            aria-describedby={describedBy}
            aria-invalid={error ? true : ariaInvalid}
            className={cn('pl-[5.25rem]', className)}
            {...inputProps}
          />
        </div>
        {description ? (
          <p id={descriptionId} className="m-0 text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
        {error ? (
          <p
            id={errorId}
            role="alert"
            className="m-0 text-sm leading-relaxed text-destructive-subtle-foreground"
          >
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);
