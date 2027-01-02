'use client';

import { forwardRef, useId, type ComponentProps, type ReactNode, type Ref } from 'react';
import { cn } from 'cn';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col gap-3 border-t border-border pt-6 first:border-t-0 first:pt-0"
    >
      <h3 className="m-0 text-base leading-snug font-semibold">{title}</h3>
      {children}
    </section>
  );
}

interface TextFieldProps extends ComponentProps<typeof Input> {
  label: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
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
  const describedBy = [
    ariaDescribedBy,
    description ? descriptionId : undefined,
    error ? errorId : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={inputId}>{label}</Label>
      <Input
        ref={ref}
        id={inputId}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : ariaInvalid}
        className={cn(
          'read-only:cursor-default read-only:bg-muted read-only:text-muted-foreground',
          className,
        )}
        {...inputProps}
      />
      {description ? (
        <p id={descriptionId} className="m-0 text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="m-0 text-sm leading-relaxed text-destructive-subtle-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
});

interface TextareaFieldProps extends ComponentProps<typeof Textarea> {
  label: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
}

export function TextareaField({
  label,
  description,
  error,
  id,
  className,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  ...textareaProps
}: TextareaFieldProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const descriptionId = `${textareaId}-description`;
  const errorId = `${textareaId}-error`;
  const describedBy = [
    ariaDescribedBy,
    description ? descriptionId : undefined,
    error ? errorId : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={textareaId}>{label}</Label>
      <Textarea
        id={textareaId}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : ariaInvalid}
        className={className}
        {...textareaProps}
      />
      {description ? (
        <p id={descriptionId} className="m-0 text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="m-0 text-sm leading-relaxed text-destructive-subtle-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface PortalSwitchRowProps {
  id: string;
  checked: boolean;
  disabled?: boolean;
  label: ReactNode;
  onCheckedChange: (checked: boolean) => void;
}

/**
 * スイッチとラベルを 44px 以上のタップ領域で一続きにした設定行。
 */
export function PortalSwitchRow({
  id,
  checked,
  disabled,
  label,
  onCheckedChange,
}: PortalSwitchRowProps) {
  return (
    <div className="relative flex min-w-0 items-center ps-3.5">
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        className="relative z-10 shrink-0"
        onCheckedChange={onCheckedChange}
      />
      <Label
        htmlFor={id}
        className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center py-2.5 pe-3.5 ps-3 text-sm font-medium leading-[1.5] text-foreground [overflow-wrap:anywhere] before:absolute before:inset-0 before:content-[''] peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
      >
        {label}
      </Label>
    </div>
  );
}

export interface PolicyUrlFieldProps {
  label: ReactNode;
  readOnly: boolean;
  readOnlyDescription: ReactNode;
  readOnlyValue: string;
  editableDescription: ReactNode;
  editableValue: string;
  placeholder: string;
  inputRef: Ref<HTMLInputElement>;
  disabled?: boolean;
  invalid: boolean;
  errorId?: string;
  onValueChange: (value: string) => void;
}

/**
 * OAuth ポリシー URL の入力欄。
 *
 * - 同期済みの値がある場合は読み取り専用で表示する。
 * - 手入力が必要な場合は URL 入力として編集・保存できる。
 */
export function PolicyUrlField({
  label,
  readOnly,
  readOnlyDescription,
  readOnlyValue,
  editableDescription,
  editableValue,
  placeholder,
  inputRef,
  disabled,
  invalid,
  errorId,
  onValueChange,
}: PolicyUrlFieldProps) {
  if (readOnly) {
    return (
      <TextField
        label={label}
        description={readOnlyDescription}
        value={readOnlyValue}
        placeholder="—"
        readOnly
        disabled={disabled}
      />
    );
  }

  return (
    <TextField
      ref={inputRef}
      label={label}
      description={editableDescription}
      placeholder={placeholder}
      value={editableValue}
      disabled={disabled}
      onChange={(event) => onValueChange(event.currentTarget.value)}
      type="url"
      aria-invalid={invalid}
      aria-describedby={errorId}
    />
  );
}

export interface PortalRequestError {
  message?: string;
  kind?: string;
  error?: string;
}

export function extractPortalErrorKey(err: PortalRequestError | undefined): string | undefined {
  const errorKey = err?.kind || err?.error;
  if (!errorKey?.includes('#')) return errorKey;
  return errorKey.split('#')[1];
}

export function resolvePortalBaseErrorMessage(
  err: PortalRequestError | undefined,
  errorKey: string | undefined,
  fallbackMessage: string,
): string {
  const message = err?.message;
  return message !== 'Invalid Request' && message && message !== errorKey
    ? message
    : fallbackMessage;
}
