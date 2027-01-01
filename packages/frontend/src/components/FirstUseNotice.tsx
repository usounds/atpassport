import type { ReactNode } from 'react';
import { cn } from 'cn';
import { IconShieldLock, IconWorld } from '@tabler/icons-react';

export function FirstUseNotice({
  title,
  notice,
  origin,
  footer,
  embedded = false,
}: {
  title: string;
  notice: string;
  origin: string;
  footer?: ReactNode;
  embedded?: boolean;
}) {
  return (
    <section
      className={cn(
        'rounded-xl border border-primary/20 bg-primary/5 p-4 text-foreground shadow-none [overflow-wrap:anywhere]',
        embedded ? 'm-0' : 'mx-4 mt-4 sm:mx-5'
      )}
      aria-labelledby="first-use-title"
      data-testid="first-use-notice"
    >
      <div className="flex items-start gap-3">
        <IconShieldLock
          size={18}
          strokeWidth={1.75}
          className="mt-0.5 shrink-0 text-primary"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <h2
            id="first-use-title"
            className="text-base leading-[1.4] font-semibold text-foreground"
          >
            {title}
          </h2>
          <p className="mt-1 text-xs leading-[1.65] text-muted-foreground">{notice}</p>
          <div className="mt-3 flex items-start gap-2 rounded-md border border-border bg-background px-3 py-2">
            <IconWorld
              size={16}
              strokeWidth={1.75}
              className="mt-0.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <bdi
              dir="ltr"
              className="min-w-0 flex-1 font-mono text-sm leading-[1.45] font-semibold text-foreground [overflow-wrap:anywhere]"
            >
              {origin}
            </bdi>
          </div>
        </div>
      </div>
      {footer && <div className="mt-3 border-t border-border pt-2">{footer}</div>}
    </section>
  );
}
