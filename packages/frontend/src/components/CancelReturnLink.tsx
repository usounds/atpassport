'use client';

import type { MouseEvent } from 'react';
import { Anchor, Group } from '@mantine/core';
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
    <Group justify="center">
      <Anchor
        href={href}
        onClick={onClick}
        size="sm"
        c="dimmed"
        underline="hover"
        aria-disabled={disabled || undefined}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          ...(disabled ? { pointerEvents: 'none', opacity: 0.5 } : {}),
        }}
      >
        <IconArrowLeft size={14} stroke={1.75} aria-hidden />
        {label}
      </Anchor>
    </Group>
  );
}
