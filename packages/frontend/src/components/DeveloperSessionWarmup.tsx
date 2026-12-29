'use client';

import { useEffect } from 'react';
import { warmDeveloperSession } from '@/lib/developer-portal-store';

export function DeveloperSessionWarmup() {
  useEffect(() => {
    warmDeveloperSession();
  }, []);

  return null;
}
