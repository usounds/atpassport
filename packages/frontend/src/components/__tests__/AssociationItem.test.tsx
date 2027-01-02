// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@/test/utils';
import { AssociationItem } from '../AssociationItem';
import { AssociationWithProfile } from '../../lib/models';
import { touchSessionAction } from '../../lib/actions';

vi.mock('../../lib/actions', () => ({
  touchSessionAction: vi.fn(() => Promise.resolve()),
}));

function openMenu(button: HTMLElement) {
  fireEvent.keyDown(button, { key: 'Enter' });
}

describe('AssociationItem', () => {
  const mockItem: AssociationWithProfile = {
    uuid: 'uuid-1',
    handle: 'user.bsky.social' as any,
    did: 'did:plc:123',
    pdsUrl: 'https://pds.example.com',
    createdAt: '2024-01-01T00:00:00Z',
    profile: {
      did: 'did:plc:123',
      handle: 'user.bsky.social' as any,
      displayName: 'Test User',
      avatar: 'https://example.com/avatar.png'
    }
  };

  const mockHandlers = {
    onMoveUp: vi.fn(),
    onMoveDown: vi.fn(),
    onDelete: vi.fn(),
    onRefresh: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders name, handle, and PDS host', () => {
    render(<AssociationItem item={mockItem} />);
    expect(screen.getByText('Test User')).toBeInTheDocument();
    expect(screen.getByText('@user.bsky.social')).toBeInTheDocument();
    expect(screen.getByText('PDS: pds.example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage Handle @user.bsky.social' })).toHaveAttribute(
      'aria-haspopup',
      'menu'
    );
  });

  it('renders the menu items with accessible names and disabled conditions', async () => {
    render(<AssociationItem item={mockItem} isFirst isLast />);
    const menuBtn = screen.getByRole('button', { name: 'Manage Handle @user.bsky.social' });
    openMenu(menuBtn);

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Manage Handle')).toBeInTheDocument();

    const moveUp = within(menu).getByRole('menuitem', { name: 'Move Up' });
    const moveDown = within(menu).getByRole('menuitem', { name: 'Move Down' });
    const refresh = within(menu).getByRole('menuitem', { name: 'Refresh Metadata' });
    const del = within(menu).getByRole('menuitem', { name: 'Delete' });

    expect(moveUp).toHaveAttribute('aria-disabled', 'true');
    expect(moveDown).toHaveAttribute('aria-disabled', 'true');
    expect(refresh).not.toHaveAttribute('aria-disabled', 'true');
    expect(del).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('handles delete confirmation with cancel focus and focus restoration', async () => {
    render(<AssociationItem item={mockItem} onDelete={mockHandlers.onDelete} />);

    const menuBtn = screen.getByRole('button', { name: 'Manage Handle @user.bsky.social' });
    openMenu(menuBtn);

    const deleteMenuItem = await screen.findByRole('menuitem', { name: 'Delete' });
    fireEvent.click(deleteMenuItem);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Confirm Delete' })).toBeInTheDocument();
    expect(
      within(dialog).getByText('Are you sure you want to delete user.bsky.social?')
    ).toBeInTheDocument();

    const cancelBtn = within(dialog).getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancelBtn).toHaveFocus());

    const confirmBtn = within(dialog).getByRole('button', { name: 'Delete' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockHandlers.onDelete).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => expect(menuBtn).toHaveFocus());
  });

  it('cancels the delete dialog and returns focus to the menu trigger', async () => {
    render(<AssociationItem item={mockItem} onDelete={mockHandlers.onDelete} />);

    const menuBtn = screen.getByRole('button', { name: 'Manage Handle @user.bsky.social' });
    openMenu(menuBtn);

    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mockHandlers.onDelete).not.toHaveBeenCalled();
    await waitFor(() => expect(menuBtn).toHaveFocus());
  });

  it('handles move up and move down', async () => {
    render(
      <AssociationItem
        item={mockItem}
        onMoveUp={mockHandlers.onMoveUp}
        onMoveDown={mockHandlers.onMoveDown}
      />
    );

    const menuBtn = screen.getByRole('button', { name: 'Manage Handle @user.bsky.social' });
    openMenu(menuBtn);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Move Up' }));

    await waitFor(() => {
      expect(mockHandlers.onMoveUp).toHaveBeenCalledTimes(1);
    });

    // Re-open menu for move down
    openMenu(menuBtn);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Move Down' }));

    await waitFor(() => {
      expect(mockHandlers.onMoveDown).toHaveBeenCalledTimes(1);
    });
  });

  it('handles refresh', async () => {
    render(<AssociationItem item={mockItem} onRefresh={mockHandlers.onRefresh} />);

    const menuBtn = screen.getByRole('button', { name: 'Manage Handle @user.bsky.social' });
    openMenu(menuBtn);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Refresh Metadata' }));

    await waitFor(() => {
      expect(mockHandlers.onRefresh).toHaveBeenCalledTimes(1);
    });
  });

  it('disables the menu trigger when disabled', () => {
    render(<AssociationItem item={mockItem} disabled />);
    expect(
      screen.getByRole('button', { name: 'Manage Handle @user.bsky.social' })
    ).toBeDisabled();
  });

  it('touches session when clicking the card body but not the menu trigger', () => {
    render(<AssociationItem item={mockItem} />);
    fireEvent.click(screen.getByText('Test User'));
    expect(touchSessionAction).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Manage Handle @user.bsky.social' }));
    expect(touchSessionAction).toHaveBeenCalledTimes(1);
  });
});
