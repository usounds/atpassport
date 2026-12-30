import { PortalLoading } from './PortalLoading';
import { PortalShell } from './PortalShell';

export default function Loading() {
  return (
    <PortalShell>
      <PortalLoading />
    </PortalShell>
  );
}
