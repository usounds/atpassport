// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@/test/utils';
import { AssociationListClient } from '../AssociationListClient';
import * as actions from '@/lib/actions';
import { useProfileStore } from '@/lib/profile-store';

vi.mock('@/lib/actions', () => ({
  moveAssociation: vi.fn(async () => true),
  removeAssociation: vi.fn(async () => true),
  refreshAssociation: vi.fn(async () => true),
  touchSessionAction: vi.fn(() => Promise.resolve()),
}));

describe('AssociationListClient', () => {
  const mockItems = [
    { uuid: 'u1', did: 'did:1', handle: 'user1.bsky.social' as any, pdsUrl: 'http://pds1', createdAt: '2024-01-01T00:00:00Z' },
    { uuid: 'u2', did: 'did:2', handle: 'user2.bsky.social' as any, pdsUrl: 'http://pds2', createdAt: '2024-01-02T00:00:00Z' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function visibleHandles() {
    return screen.getAllByText(/^@user\d/).map(el => el.textContent);
  }

  async function openMenuFor(handle: string) {
    const menuBtn = screen.getByRole('button', {
      name: `Manage Handle @${handle}`,
    });
    await act(async () => {
      fireEvent.keyDown(menuBtn, { key: 'Enter' });
    });
  }

  async function chooseMenuItem(name: string) {
    const item = await screen.findByRole('menuitem', { name });
    await act(async () => {
      fireEvent.click(item);
    });
  }

  async function confirmDeleteFromDialog() {
    const dialog = await screen.findByRole('dialog');
    const confirmBtn = within(dialog).getByRole('button', { name: 'Delete' });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });
  }

  it('renders a list of items', () => {
    render(<AssociationListClient initialItems={mockItems} />);
    expect(screen.getAllByText(/user1\.bsky\.social/)).toHaveLength(2);
  });

  it('preserves cached profile across server revalidation without re-fetching unchanged DIDs', async () => {
    useProfileStore.setState({
      profiles: {
        'did:1': { did: 'did:1', handle: 'user1.bsky.social', displayName: 'User One' } as any,
      },
      timestamps: { 'did:1': Date.now() },
      _hasHydrated: true,
    });
    const fetchSpy = vi.spyOn(useProfileStore.getState(), 'fetchProfiles').mockResolvedValue({
      'did:1': { did: 'did:1', handle: 'user1.bsky.social', displayName: 'User One' } as any,
    });

    const firstRenderItems = [
      { uuid: 'u1', did: 'did:1', handle: 'user1.bsky.social' as any, pdsUrl: 'http://pds1', createdAt: '2024-01-01T00:00:00Z', profile: null },
    ];
    const { rerender } = render(<AssociationListClient initialItems={firstRenderItems} />);
    expect(screen.getByText('User One')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Simulate RSC revalidation (e.g. after toggling Express Login) passing a fresh array with profile: null
    const secondRenderItems = [
      { uuid: 'u1', did: 'did:1', handle: 'user1.bsky.social' as any, pdsUrl: 'http://pds1', createdAt: '2024-01-01T00:00:00Z', profile: null },
    ];
    rerender(<AssociationListClient initialItems={secondRenderItems} />);

    expect(screen.getByText('User One')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    fetchSpy.mockRestore();
  });

  it('marks the session as used when the list is shown', () => {
    render(<AssociationListClient initialItems={mockItems} />);
    expect(actions.touchSessionAction).toHaveBeenCalledTimes(1);
  });

  it('removes the deleted item from the visible list after server revalidation', async () => {
    const { rerender } = render(<AssociationListClient initialItems={mockItems} />);

    await openMenuFor('user1.bsky.social');
    await chooseMenuItem('Delete');
    await confirmDeleteFromDialog();

    await waitFor(() => {
      expect(actions.removeAssociation).toHaveBeenCalledWith('did:1');
    });
    expect(screen.queryByText('@user1.bsky.social')).toBeInTheDocument();

    // Simulate server revalidation replacing the list with the remaining item.
    rerender(<AssociationListClient initialItems={[mockItems[1]]} />);

    expect(screen.queryByText('@user1.bsky.social')).not.toBeInTheDocument();
    expect(screen.getByText('@user2.bsky.social')).toBeInTheDocument();
  });

  it('moves focus to the empty-state handle input after deleting the last item', async () => {
    function ListOrEmpty({ items }: { items: typeof mockItems }) {
      return items.length === 0 ? (
        <input name="handle" aria-label="Handle" />
      ) : (
        <AssociationListClient initialItems={items} />
      );
    }

    const { rerender } = render(<ListOrEmpty items={[mockItems[0]]} />);

    await openMenuFor('user1.bsky.social');
    await chooseMenuItem('Delete');
    await confirmDeleteFromDialog();

    await waitFor(() => {
      expect(actions.removeAssociation).toHaveBeenCalledWith('did:1');
    });

    // Simulate server revalidation replacing the list with the empty-state form.
    rerender(<ListOrEmpty items={[]} />);

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Handle' })).toHaveFocus();
    });
  });

  it('moves an item up and shows the updated order after server revalidation', async () => {
    const { rerender } = render(<AssociationListClient initialItems={mockItems} />);

    await openMenuFor('user2.bsky.social');
    await chooseMenuItem('Move Up');

    await waitFor(() => {
      expect(actions.moveAssociation).toHaveBeenCalledWith('did:2', 'up');
    });

    rerender(<AssociationListClient initialItems={[mockItems[1], mockItems[0]]} />);

    expect(visibleHandles()).toEqual([
      '@user2.bsky.social',
      '@user1.bsky.social',
    ]);
  });

  it('moves an item down and shows the updated order after server revalidation', async () => {
    const { rerender } = render(<AssociationListClient initialItems={mockItems} />);

    await openMenuFor('user1.bsky.social');
    await chooseMenuItem('Move Down');

    await waitFor(() => {
      expect(actions.moveAssociation).toHaveBeenCalledWith('did:1', 'down');
    });

    rerender(<AssociationListClient initialItems={[mockItems[1], mockItems[0]]} />);

    expect(visibleHandles()).toEqual([
      '@user2.bsky.social',
      '@user1.bsky.social',
    ]);
  });

  it('refreshes an item and shows updated metadata after server revalidation', async () => {
    const { rerender } = render(<AssociationListClient initialItems={mockItems} />);

    await openMenuFor('user1.bsky.social');
    await chooseMenuItem('Refresh Metadata');

    await waitFor(() => {
      expect(actions.refreshAssociation).toHaveBeenCalledWith('did:1');
    });

    // Simulate server revalidation returning refreshed profile metadata.
    rerender(
      <AssociationListClient
        initialItems={[
          {
            ...mockItems[0],
            profile: {
              did: 'did:1',
              handle: 'user1.bsky.social',
              displayName: 'Refreshed One',
            } as any,
          },
          mockItems[1],
        ]}
      />,
    );

    expect(screen.getByText('Refreshed One')).toBeInTheDocument();
  });
});
