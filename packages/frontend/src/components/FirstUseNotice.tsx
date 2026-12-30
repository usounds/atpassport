import type { ReactNode } from 'react';
import { Globe } from 'lucide-react';
import { Text } from '@mantine/core';
import { IconShieldLock } from '@tabler/icons-react';
import styles from './AssociationList.module.css';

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
      className={embedded ? `${styles.firstUse} ${styles.firstUseEmbedded}` : styles.firstUse}
      aria-labelledby="first-use-title"
      data-testid="first-use-notice"
    >
      <div className={styles.firstUseMain}>
        <span className={styles.firstUseBadge} aria-hidden="true">
          <IconShieldLock size={20} stroke={1.9} />
        </span>
        <div className={styles.firstUseContent}>
          <Text component="h2" id="first-use-title" className={styles.firstUseTitle}>
            {title}
          </Text>
          <Text component="p" className={styles.firstUseNotice}>
            {notice}
          </Text>
          <div className={styles.firstUseDestination}>
            <Globe size={14} strokeWidth={2} aria-hidden />
            <bdi dir="ltr" className={styles.firstUseOriginValue}>
              {origin}
            </bdi>
          </div>
        </div>
      </div>
      {footer && (
        <div className={styles.legalSection}>
          {footer}
        </div>
      )}
    </section>
  );
}
