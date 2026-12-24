import { getTranslations } from 'next-intl/server';
import Image from 'next/image';
import classes from './PassportVisual.module.css';

/**
 * Hero illustration: a passport whose data page carries a handle, stamped by
 * the apps it gets you into. Decorative, so it is exposed as one image.
 */
export async function PassportVisual({ apps }: { apps: readonly string[] }) {
  const t = await getTranslations('Home');

  return (
    <div className={classes.wrap} role="img" aria-label={t('mock_label')}>
      <div className={classes.passport}>
        <div className={classes.cover}>
          <Image src="/icon128.svg" alt="" width={18} height={18} />
          <span className={classes.brand}>@passport</span>
          <span className={classes.type}>PASSPORT</span>
        </div>
        <div className={classes.page}>
          <div className={classes.photo}>A</div>
          <dl className={classes.fields}>
            <div>
              <dt>NAME</dt>
              <dd>Alice</dd>
            </div>
            <div>
              <dt>HANDLE</dt>
              <dd className={classes.handle}>alice.bsky.social</dd>
            </div>
          </dl>
        </div>
        <div className={classes.mrz}>
          P&lt;ATPROTO&lt;&lt;ALICE&lt;BSKY&lt;SOCIAL&lt;&lt;&lt;&lt;&lt;&lt;&lt;
        </div>
      </div>
      {apps.slice(0, 3).map((app, index) => (
        <span key={app} className={`${classes.stamp} ${classes[`stamp${index + 1}`]}`}>
          <span className={classes.stampSmall}>SIGNED IN</span>
          {app}
        </span>
      ))}
    </div>
  );
}
