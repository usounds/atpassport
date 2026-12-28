// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test/utils';
import { AssociationList } from '../AssociationList';
import { ExtensionSection } from '../ExtensionSection';
import { getSessionUuid } from '@/lib/session';
import { getSessionAssociationsAndSettings } from '@/lib/models';

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('@/lib/session', () => ({
  getSessionUuid: vi.fn(),
}));

vi.mock('@/lib/models', () => ({
  getSessionAssociationsAndSettings: vi.fn(),
}));

vi.mock('../AssociationListClient', () => ({
  AssociationListClient: ({ initialItems }: { initialItems: unknown[] }) => (
    <div data-testid="association-list-client">{initialItems.length}</div>
  ),
}));

vi.mock('../ExpressLoginSetting', () => ({
  ExpressLoginSetting: () => <div data-testid="express-login-setting" />,
}));

vi.mock('../RegisterForm', () => ({
  RegisterForm: ({ handleCount }: { handleCount?: number }) => (
    <div data-testid="register-form">{handleCount}</div>
  ),
}));

vi.mock('../ShareSection', () => ({
  ShareSection: () => <div data-testid="share-section" />,
}));

describe('Server sections (AssociationList & ExtensionSection)', () => {
  it('renders onboarding RegisterForm when session has no handles', async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce(null);

    const ui = await AssociationList();
    render(ui);

    expect(screen.getByText('first_handle')).toBeInTheDocument();
    expect(screen.getByTestId('register-form')).toHaveTextContent('0');
    expect(screen.queryByTestId('share-section')).not.toBeInTheDocument();
  });

  it('renders ledger, ExpressLoginSetting, and ShareSection when handles exist', async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce('uuid-1');
    vi.mocked(getSessionAssociationsAndSettings).mockResolvedValueOnce({
      associations: [
        {
          uuid: 'uuid-1',
          did: 'did:plc:alice',
          handle: 'alice.bsky.social',
          pdsUrl: 'https://bsky.social',
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
      expressLogin: true,
      expressTargetDid: 'did:plc:alice',
      expressDelay: 'normal',
    });

    const ui = await AssociationList();
    render(ui);

    expect(screen.getByTestId('association-list-client')).toHaveTextContent('1');
    expect(screen.getByTestId('express-login-setting')).toBeInTheDocument();
    expect(screen.getByTestId('share-section')).toBeInTheDocument();
  });

  it('renders ExtensionSection with Chrome and Firefox links', async () => {
    const ui = await ExtensionSection();
    render(ui);

    expect(screen.getByRole('link', { name: 'Chrome' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Firefox' })).toBeInTheDocument();
  });
});
