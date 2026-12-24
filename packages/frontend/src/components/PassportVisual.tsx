import { getTranslations } from 'next-intl/server';
import { UserRound } from 'lucide-react';
import Image from 'next/image';
import classes from './PassportVisual.module.css';

/**
 * Hero illustration: a passport whose data page carries a handle, stamped by
 * the apps it gets you into. Decorative, so it is exposed as one image.
 */
export async function PassportVisual({ apps = [], blank = false }: { apps?: readonly string[]; blank?: boolean }) {
  const t = await getTranslations('Home');

  return (
    <div className={blank ? classes.blank : classes.wrap} role="img" aria-hidden={blank} aria-label={blank ? undefined : t('mock_label')}>
      <div className={classes.passport}>
        <div className={classes.cover}>
          <Image src="/icon128.svg" alt="" width={18} height={18} />
          <span className={classes.brand}>@passport</span>
          <span className={classes.type}>PASSPORT</span>
        </div>
        <div className={classes.page}>
          {blank ? (
            <div className={classes.photo}>
              <UserRound size={42} strokeWidth={1.4} />
            </div>
          ) : <AlicePortrait />}
          <dl className={classes.fields}>
            <div>
              <dt>NAME</dt>
              <dd>{blank ? <span className={classes.line} /> : 'Alice'}</dd>
            </div>
            <div>
              <dt>HANDLE</dt>
              <dd className={classes.handle}>
                @{blank ? <span className={classes.line} /> : 'alice.bsky.social'}
              </dd>
            </div>
          </dl>
        </div>
        <div className={classes.mrz}>
          P&lt;ATPROTO&lt;&lt;{blank ? '<'.repeat(24) : 'ALICE<BSKY<SOCIAL<<<<<<<'}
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

function AlicePortrait() {
  return (
    <svg className={classes.photo} viewBox="0 0 76 92" aria-hidden="true">
      <rect width="76" height="92" fill="#badefc" />
      <path fill="#263859" d="M10 58Q12 42 12 33C12 1 60-5 64 31L67 60Q64 77 38 76T10 58" />
      <path fill="#2462b9" d="M3 92Q5 68 38 68T73 92" />
      <path fill="#ffbf97" d="M31 56H45V70Q38 82 31 70Z" />
      <path fill="#fffdf7" d="M30 67L38 75L30 81L22 70ZM46 67L38 75L46 81L54 70Z" />
      <g fill="#ffd2af">
        <circle cx="18" cy="44" r="5" />
        <circle cx="58" cy="44" r="5" />
        <path d="M18 35Q35 33 44 19Q49 31 58 34V43C58 71 18 71 18 43Z" />
      </g>
      <g fill="#263859">
        <ellipse cx="30" cy="42" rx="2" ry="2.8" />
        <ellipse cx="46" cy="42" rx="2" ry="2.8" />
      </g>
      <g fill="#fa9985">
        <ellipse cx="24" cy="48" rx="4" ry="2" />
        <ellipse cx="52" cy="48" rx="4" ry="2" />
      </g>
      <path d="M34 52Q38 56 42 52" stroke="#a64d42" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M17 28L25 22M20 32L28 26" stroke="#f3d27a" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
