// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '../../test/utils';
import { AuthAccountItem } from '../AuthAccountItem';
import { AssociationWithProfile } from '../../lib/models';

vi.mock('nextjs-toploader', () => ({
  useTopLoader: () => ({
    start: vi.fn(),
    stop: vi.fn(),
  }),
}));

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => (key: string) => key,
  };
});

const menuButtonName = (handle: string) => new RegExp(`^manage_account @${handle.replace('.', '\\.')}$`);

function openMenu(button: HTMLElement) {
  fireEvent.keyDown(button, { key: 'Enter' });
}

describe('AuthAccountItem', () => {
  const mockItem: AssociationWithProfile = {
    uuid: 'uuid-1',
    did: 'did:plc:1',
    handle: 'user.test' as any,
    pdsUrl: 'http://pds',
    profile: { did: 'did:plc:1', handle: 'user.test' as any, displayName: 'User Name', avatar: 'http://avatar' },
    createdAt: '2023-01-01',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('location', { replace: vi.fn() });
  });

  it('renders account information correctly', () => {
    render(<AuthAccountItem item={mockItem} index={0} isFirst={true} isLast={false} onSelect={vi.fn()} callback="https://cb.example" />);
    expect(screen.getByText('User Name')).toBeInTheDocument();
    expect(screen.getByText('@user.test')).toBeInTheDocument();
    expect(screen.getByText('PDS: pds')).toBeInTheDocument();
  });

  it('uses a native button with display name and handle in its accessible name', () => {
    render(<AuthAccountItem item={mockItem} index={0} isFirst={true} isLast={false} onSelect={vi.fn()} callback="https://cb.example" />);

    const selectButton = screen.getByTestId('auth-account-select');
    expect(selectButton.tagName).toBe('BUTTON');
    expect(selectButton).toHaveAttribute('type', 'button');
    expect(selectButton).toHaveAttribute('aria-labelledby');
    expect(selectButton).not.toHaveAttribute('aria-label');
    expect(screen.queryByLabelText(/Select user\.test/)).not.toBeInTheDocument();
    expect(selectButton).toHaveAccessibleName('User Name @user.test');

    const displayName = screen.getByText('User Name');
    const handle = screen.getByText('@user.test');
    const pds = screen.getByText('PDS: pds');
    const stack = displayName.parentElement;
    expect(stack).toHaveClass('flex', 'min-w-0', 'flex-1', 'flex-col');
    expect(displayName.tagName).toBe('SPAN');
    expect(handle.tagName).toBe('SPAN');
    expect(pds.tagName).toBe('SPAN');
    expect(displayName).toHaveClass('truncate');
    expect(handle).toHaveClass('[overflow-wrap:anywhere]');
    expect(pds).toHaveClass('[overflow-wrap:anywhere]');
    expect(stack).toContainElement(handle);
    expect(stack).toContainElement(pds);
  });

  it('calls onSelect and redirects when clicked', async () => {
    const onSelect = vi.fn();
    render(<AuthAccountItem item={mockItem} index={0} isFirst={true} isLast={false} onSelect={onSelect} callback="https://cb.example" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'User Name @user.test' }));
    });
    expect(onSelect).toHaveBeenCalledWith(mockItem);
    expect(window.location.replace).toHaveBeenCalled();
    const callback = new URL(vi.mocked(window.location.replace).mock.calls[0][0]);
    expect(callback.searchParams.get('handle')).toBe('user.test');
    expect(callback.searchParams.get('username')).toBe('user.test');
  });

  it('disables selection and the menu when disabled', () => {
    render(
      <AuthAccountItem
        item={mockItem}
        index={0}
        isFirst={true}
        isLast={false}
        disabled
        onSelect={vi.fn()}
        callback="https://cb.example"
      />,
    );

    expect(screen.getByTestId('auth-account-select')).toBeDisabled();
    expect(screen.getByRole('button', { name: menuButtonName('user.test') })).toBeDisabled();
    expect(screen.getByTestId('auth-account-select')).toHaveClass('opacity-60');
  });

  it('renders menu items with accessible names and disabled conditions', async () => {
    render(<AuthAccountItem item={mockItem} index={0} isFirst={true} isLast={true} onSelect={vi.fn()} callback="https://cb.example" />);

    const menuBtn = screen.getByRole('button', { name: menuButtonName('user.test') });
    expect(menuBtn).toHaveAttribute('aria-haspopup', 'menu');
    openMenu(menuBtn);

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('manage_account')).toBeInTheDocument();
    const moveUp = within(menu).getByRole('menuitem', { name: 'move_up' });
    const moveDown = within(menu).getByRole('menuitem', { name: 'move_down' });
    const refresh = within(menu).getByRole('menuitem', { name: 'refresh_metadata' });
    const deleteItem = within(menu).getByRole('menuitem', { name: 'delete' });

    expect(moveUp).toHaveAttribute('aria-disabled', 'true');
    expect(moveDown).toHaveAttribute('aria-disabled', 'true');
    expect(refresh).not.toHaveAttribute('aria-disabled', 'true');
    expect(deleteItem).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('triggers refresh metadata action', async () => {
    const onRefresh = vi.fn();
    render(<AuthAccountItem item={mockItem} index={0} isFirst={true} isLast={false} onSelect={vi.fn()} onRefresh={onRefresh} callback="https://cb.example" />);

    openMenu(screen.getByRole('button', { name: menuButtonName('user.test') }));
    const refreshItem = await screen.findByRole('menuitem', { name: 'refresh_metadata' });
    await act(async () => {
      fireEvent.click(refreshItem);
    });

    expect(onRefresh).toHaveBeenCalled();
  });

  it('triggers move actions', async () => {
    const onMoveUp = vi.fn();
    const onMoveDown = vi.fn();
    render(<AuthAccountItem item={mockItem} index={1} isFirst={false} isLast={false} onSelect={vi.fn()} onMoveUp={onMoveUp} onMoveDown={onMoveDown} callback="https://cb.example" />);

    const menuBtn = screen.getByRole('button', { name: menuButtonName('user.test') });
    openMenu(menuBtn);
    const upItem = await screen.findByRole('menuitem', { name: 'move_up' });
    await act(async () => {
      fireEvent.click(upItem);
    });
    expect(onMoveUp).toHaveBeenCalled();

    openMenu(menuBtn);
    const downItem = await screen.findByRole('menuitem', { name: 'move_down' });
    await act(async () => {
      fireEvent.click(downItem);
    });
    expect(onMoveDown).toHaveBeenCalled();
  });

  it('focuses the cancel button on delete dialog open and restores focus to the menu button on cancel', async () => {
    const onDelete = vi.fn();
    render(<AuthAccountItem item={mockItem} index={0} isFirst={true} isLast={false} onSelect={vi.fn()} onDelete={onDelete} callback="https://cb.example" />);

    const menuBtn = screen.getByRole('button', { name: menuButtonName('user.test') });
    openMenu(menuBtn);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'delete' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'confirm_delete_title' })).toBeInTheDocument();
    expect(within(dialog).getByText('confirm_delete_text')).toBeInTheDocument();

    const cancelBtn = within(dialog).getByRole('button', { name: 'cancel' });
    await waitFor(() => expect(cancelBtn).toHaveFocus());

    fireEvent.click(cancelBtn);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onDelete).not.toHaveBeenCalled();
    await waitFor(() => expect(menuBtn).toHaveFocus());
  });

  it('shows and confirms deletion', async () => {
    const onDelete = vi.fn();
    render(<AuthAccountItem item={mockItem} index={0} isFirst={true} isLast={false} onSelect={vi.fn()} onDelete={onDelete} callback="https://cb.example" />);

    openMenu(screen.getByRole('button', { name: menuButtonName('user.test') }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'delete' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'confirm_delete_title' })).toBeInTheDocument();

    const confirmBtn = within(dialog).getByRole('button', { name: 'delete' });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    await waitFor(() => {
      expect(onDelete).toHaveBeenCalled();
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
