import type { ReactNode } from 'react';
import { Pause, Plane, UserRound } from 'lucide-react';
import { BrandIcon } from './BrandIcon';
import { PassportMark } from './PassportMark';
import classes from './PassportVisual.module.css';

export function PassportCard({ name, handle, pds, portrait, departure, pendingDeparture, footer }: {
  name?: string;
  handle?: string;
  pds?: string;
  portrait?: ReactNode;
  departure?: { domain: string; date: string };
  pendingDeparture?: {
    durationMs: number;
    paused?: boolean;
    resetKey?: number;
    domain?: string;
    destinationText?: string;
    statusText?: string;
  };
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
        <span className={classes.brand}>atpassport</span>
        <PassportMark />
      </div>
      <div className={classes.sheet}>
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
        {departure ? (
          <div className={classes.exitStamp}>
            <span className={classes.stampSmall}>DEPARTURE</span>
            <time dateTime={departure.date}>{departure.date.replaceAll('-', '.')}</time>
            <bdi dir="ltr">{departure.domain}</bdi>
          </div>
        ) : pendingDeparture ? (
          <div
            className={classes.pendingStamp}
            data-testid="express-countdown"
            data-paused={pendingDeparture.paused || undefined}
          >
            <div className={`${classes.exitStamp} ${classes.stampSizer}`} aria-hidden="true">
              <span className={classes.stampSmall}>000000000</span>
              <time>0000.00.00</time>
              <bdi dir="ltr">{pendingDeparture.domain || '\u00A0'}</bdi>
            </div>
            {(pendingDeparture.destinationText || pendingDeparture.statusText) && (
              <div className={classes.pendingStatus} aria-live="polite">
                {pendingDeparture.destinationText && (
                  <div className={classes.pendingDest}>{pendingDeparture.destinationText}</div>
                )}
                {pendingDeparture.statusText && (
                  <div className={classes.pendingSub}>{pendingDeparture.statusText}</div>
                )}
              </div>
            )}
            <div className={classes.pendingRingWrap} aria-hidden="true">
              <svg viewBox="0 0 60 60" width={60} height={60} className={classes.pendingRingSvg}>
                <circle cx="30" cy="30" r="24" className={classes.pendingRingTrack} />
                <circle
                  key={pendingDeparture.resetKey}
                  cx="30"
                  cy="30"
                  r="24"
                  className={classes.pendingRingProgress}
                  style={{ animationDuration: `${pendingDeparture.durationMs}ms` }}
                />
              </svg>
              <span className={classes.pendingRingCenter}>
                {pendingDeparture.paused ? (
                  <Pause size={18} strokeWidth={2.2} />
                ) : (
                  <Plane size={18} strokeWidth={2} className={classes.pendingRingPlane} />
                )}
              </span>
            </div>
          </div>
        ) : null}
      </div>
      <div className={classes.mrz} aria-hidden="true">
        <div>{mrzLine1Raw.padEnd(mrzWidth, '<')}</div>
        <div>{mrzLine2Raw.padEnd(mrzWidth, '<')}</div>
      </div>
      {footer}
    </div>
  );
}
