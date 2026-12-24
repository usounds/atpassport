import type { ReactNode } from 'react';
import { UserRound } from 'lucide-react';
import Image from 'next/image';
import { PassportMark } from './PassportMark';
import classes from './PassportVisual.module.css';

export function PassportCard({ name, handle, portrait, departure }: {
  name?: string;
  handle?: string;
  portrait?: ReactNode;
  departure?: { domain: string; date: string };
}) {
  return (
    <div className={classes.passport}>
      <div className={classes.cover}>
        <Image src="/icon128.svg" alt="" width={18} height={18} />
        <span className={classes.brand}>@passport</span>
        <PassportMark />
      </div>
      <div className={classes.page}>
        {portrait ?? (
          <div className={classes.photo}>
            <UserRound size={42} strokeWidth={1.4} />
          </div>
        )}
        <dl className={classes.fields}>
          <div>
            <dt>NAME</dt>
            <dd>{name || <span className={classes.line} />}</dd>
          </div>
          <div>
            <dt>HANDLE</dt>
            <dd className={classes.handle}>
              @{handle || <span className={classes.line} />}
            </dd>
          </div>
        </dl>
      </div>
      {departure && (
        <div className={classes.exitStamp}>
          <span className={classes.stampSmall}>DEPARTURE</span>
          <time dateTime={departure.date}>{departure.date.replaceAll('-', '.')}</time>
          <bdi dir="ltr">{departure.domain}</bdi>
        </div>
      )}
      <div className={classes.mrz} aria-hidden="true">
        P&lt;ATPROTO&lt;&lt;{(handle ?? '').toUpperCase().replaceAll('.', '<').padEnd(24, '<')}
      </div>
    </div>
  );
}
