// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@/test/utils';
import { AssociationListClient } from '../AssociationListClient';
import * as actions from '@/lib/actions';
import { useProfileStore } from '@/lib/profile-store';

vi.mock('@/lib/actions', () => ({
  moveAssociation: vi.fn(async () => true),
  removeAssociation: vi.fn(async () => true),
  refreshAssociation: vi.fn(async () => true),
  touchSessionAction: vi.fn(() => Promise.resolve()),
}));

// Mock mantine core components to avoid transition issues
vi.mock('@mantine/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mantine/core')>();
  return {
    ...actual,
    Transition: ({ children, mounted }: any) => mounted ? children({ transition: {} }) : null,
  };
});

describe('AssociationListClient', () => {
  const mockItems = [
    { uuid: 'u1', did: 'did:1', handle: 'user1.bsky.social' as any, pdsUrl: 'http://pds1', createdAt: '2024-01-01T00:00:00Z' },
    { uuid: 'u2', did: 'did:2', handle: 'user2.bsky.social' as any, pdsUrl: 'http://pds2', createdAt: '2024-01-02T00:00:00Z' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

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

  it('handles item deletion', async () => {
    render(<AssociationListClient initialItems={mockItems} />);
    
    // Open menu for first item
    const menuBtns = screen.getAllByRole('button');
    await act(async () => {
      fireEvent.keyDown(menuBtns[0], { key: 'Enter' });
    });
    
    const deleteBtn = await screen.findByText('Delete');
    await act(async () => {
      fireEvent.click(deleteBtn);
    });
    
    // Find confirm button in modal
    // It's a red button with "Delete" text
    const confirmBtn = await screen.findByRole('button', { name: /^Delete$/ });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });
    
    await waitFor(() => {
      expect(actions.removeAssociation).toHaveBeenCalledWith('did:1');
    });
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

    const menuBtn = screen.getByRole('button', {
      name: 'Manage Handle @user1.bsky.social',
    });
    await act(async () => {
      fireEvent.keyDown(menuBtn, { key: 'Enter' });
    });

    const deleteItem = await screen.findByRole('menuitem', { name: 'Delete' });
    await act(async () => {
      fireEvent.click(deleteItem);
    });

    const confirmBtn = await screen.findByRole('button', { name: /^Delete$/ });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    await waitFor(() => {
      expect(actions.removeAssociation).toHaveBeenCalledWith('did:1');
    });

    // Simulate server revalidation replacing the list with the empty-state form.
    rerender(<ListOrEmpty items={[]} />);

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Handle' })).toHaveFocus();
    });
  });

  it('handles item move up', async () => {
    render(<AssociationListClient initialItems={mockItems} />);
    const menuBtns = screen.getAllByRole('button');
    await act(async () => {
      fireEvent.keyDown(menuBtns[1], { key: 'Enter' });
    });
    const moveUpBtn = await screen.findByText('Move Up');
    await act(async () => {
      fireEvent.click(moveUpBtn);
    });
    
    await waitFor(() => {
      expect(actions.moveAssociation).toHaveBeenCalled();
    });
  });

  it('handles item move down', async () => {
    render(<AssociationListClient initialItems={mockItems} />);
    const menuBtns = screen.getAllByRole('button');
    await act(async () => {
      fireEvent.keyDown(menuBtns[0], { key: 'Enter' });
    });
    const moveDownBtn = await screen.findByText('Move Down');
    await act(async () => {
      fireEvent.click(moveDownBtn);
    });
    
    await waitFor(() => {
      expect(actions.moveAssociation).toHaveBeenCalled();
    });
  });

  it('handles item refresh', async () => {
    render(<AssociationListClient initialItems={mockItems} />);
    const menuBtns = screen.getAllByRole('button');
    await act(async () => {
      fireEvent.keyDown(menuBtns[0], { key: 'Enter' });
    });
    const refreshBtn = await screen.findByText('Refresh Metadata');
    await act(async () => {
      fireEvent.click(refreshBtn);
    });
    
    await waitFor(() => {
      expect(actions.refreshAssociation).toHaveBeenCalledWith('did:1');
    });
  });
});
