'use client';

import type { MouseEvent } from 'react';
import { cn } from 'cn';
import { IconArrowLeft } from '@tabler/icons-react';

/**
 * Low-emphasis "cancel and go back" link shown to clients that opted in to
 * error callbacks. Rendered as a real link so it works before hydration;
 * afterwards it uses location.replace so the back button does not return
 * to atpassport.
 */
export function CancelReturnLink({
  href,
  label,
  disabled = false,
}: {
  href: string;
  label: string;
  disabled?: boolean;
}) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (!disabled) window.location.replace(href);
  };

  return (
    <div className="flex justify-center">
      <a
        href={href}
        onClick={onClick}
        aria-disabled={disabled || undefined}
        className={cn(
          'inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground hover:underline underline-offset-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          disabled && 'pointer-events-none opacity-50'
        )}
      >
        <IconArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
        {label}
      </a>
    </div>
  );
}
