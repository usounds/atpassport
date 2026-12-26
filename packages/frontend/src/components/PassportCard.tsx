import type { ReactNode } from 'react';
import { UserRound } from 'lucide-react';
import { BrandIcon } from './BrandIcon';
import { PassportMark } from './PassportMark';
import classes from './PassportVisual.module.css';

export function PassportCard({ name, handle, pds, portrait, departure, footer }: {
  name?: string;
  handle?: string;
  pds?: string;
  portrait?: ReactNode;
  departure?: { domain: string; date: string };
  footer?: ReactNode;
}) {
  const toMrz = (value?: string) => (value ?? '').toUpperCase().replace(/[^A-Z0-9.]/g, '<');
  const mrzLine1Raw = `P<ATPROTO<<${toMrz(handle)}`;
  const mrzLine2Raw = toMrz(pds);
  const mrzWidth = Math.max(72, mrzLine1Raw.length, mrzLine2Raw.length);

  return (
    <div className={classes.passport}>
      <div className={classes.cover}>
        <BrandIcon size={18} />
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
        <div>{mrzLine1Raw.padEnd(mrzWidth, '<')}</div>
        <div>{mrzLine2Raw.padEnd(mrzWidth, '<')}</div>
      </div>
      {footer}
    </div>
  );
}
