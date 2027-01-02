'use client';

import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';

interface CustomBadgeProps extends Omit<ComponentProps<'span'>, 'color'> {
  children: ReactNode;
  color?: string;
  variant?: 'light' | 'filled' | 'dot';
  style?: CSSProperties;
}

const dotColorClass: Record<string, string> = {
  teal: 'bg-success',
  gray: 'bg-muted-foreground',
  blue: 'bg-primary',
  orange: 'bg-warning',
  red: 'bg-destructive',
};

export function CustomBadge({
  children,
  color = 'blue',
  variant = 'light',
  className,
  style,
  ...others
}: CustomBadgeProps) {
  if (variant === 'dot') {
    return (
      <Badge
        variant="outline"
        className={cn(
          'gap-1.5 border-foreground/15 bg-transparent text-foreground/80',
          className
        )}
        style={style}
        {...others}
      >
        <span
          aria-hidden="true"
          className={cn(
            'size-2 shrink-0 rounded-full',
            dotColorClass[color] ?? 'bg-muted-foreground'
          )}
        />
        {children}
      </Badge>
    );
  }

  if (variant === 'filled') {
    if (color === 'teal') {
      return (
        <Badge
          className={cn('border-transparent bg-success text-success-foreground', className)}
          style={style}
          {...others}
        >
          {children}
        </Badge>
      );
    }
    if (color === 'orange') {
      return (
        <Badge
          className={cn('border-transparent bg-warning text-warning-foreground', className)}
          style={style}
          {...others}
        >
          {children}
        </Badge>
      );
    }
    if (color === 'red') {
      return (
        <Badge variant="destructive" className={className} style={style} {...others}>
          {children}
        </Badge>
      );
    }
    // blue / gray (and default) map to the primary tint in Phase 2.
    // Selected chips must read stronger than unselected chips.
    return (
      <Badge
        variant="info"
        className={cn('border-primary/40 bg-primary/10 text-primary', className)}
        style={style}
        {...others}
      >
        {children}
      </Badge>
    );
  }

  // light variant (default)
  if (color === 'teal') {
    return (
      <Badge variant="success" className={className} style={style} {...others}>
        {children}
      </Badge>
    );
  }
  if (color === 'orange') {
    return (
      <Badge variant="warning" className={className} style={style} {...others}>
        {children}
      </Badge>
    );
  }
  if (color === 'red') {
    return (
      <Badge
        variant="outline"
        className={cn(
          'border-destructive-border bg-destructive-subtle text-destructive-subtle-foreground',
          className
        )}
        style={style}
        {...others}
      >
        {children}
      </Badge>
    );
  }
  // blue / gray (and default) map to secondary in Phase 2.
  // Keep unselected chips readable but calmer than selected chips.
  return (
    <Badge
      variant="secondary"
      className={cn('border-foreground/15 bg-secondary text-foreground/80', className)}
      style={style}
      {...others}
    >
      {children}
    </Badge>
  );
}
