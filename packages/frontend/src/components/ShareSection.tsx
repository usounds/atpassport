'use client';

import { useRef, useState } from 'react';
import { IconShare } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { ShareModal } from './ShareModal';

export function ShareSection() {
  const t = useTranslations('Share');
  const [opened, setOpened] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="flex justify-center">
      <Button
        ref={triggerRef}
        variant="default"
        size="lg"
        onClick={() => setOpened(true)}
      >
        <IconShare size={18} strokeWidth={1.75} aria-hidden />
        {t('title')}
      </Button>
      <ShareModal
        opened={opened}
        onClose={() => setOpened(false)}
        returnFocusRef={triggerRef}
      />
    </div>
  );
}
