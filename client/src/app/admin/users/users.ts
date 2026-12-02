import { Component, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
interface AdminUser {
  id: string;
  userName: string | null;
  email: string | null;
  roles: string[];
}

@Component({
  imports: [RouterLink],
  selector: 'app-users',
  standalone: true,
  styleUrl: './users.css',
  templateUrl: './users.html',
})
export class Users implements OnInit {
  readonly users = signal<AdminUser[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');

  readonly selectedUser = signal<AdminUser | null>(null);
  readonly deleting = signal(false);
  readonly deleteError = signal('');

  openDeleteDialog(user: AdminUser, dialog: HTMLDialogElement): void {
    if (dialog.open || this.deleting()) return;

    this.selectedUser.set(user);
    this.deleteError.set('');
    dialog.showModal();
  }

  onDeleteDialogClosed(): void {
    this.selectedUser.set(null);
    this.deleteError.set('');
  }

  preventCancelWhileDeleting(event: Event): void {
    if (this.deleting()) event.preventDefault();
  }

  async confirmDelete(dialog: HTMLDialogElement, heading: HTMLElement): Promise<void> {
    const user = this.selectedUser();
    if (!user || this.deleting() || !dialog.open) return;

    this.deleting.set(true);
    this.deleteError.set('');

    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
      });

      if (response.status !== 204) {
        const fallback = response.status === 401
          ? 'Your session has expired. Please sign in again.'
          : 'Could not delete this user. Please try again.';
        const contentType = response.headers.get('content-type') ?? '';
        const details = contentType.includes('json')
          ? await response.json().catch(() => null)
          : contentType.includes('text/plain')
            ? await response.text().catch(() => null)
            : null;
        const message = typeof details === 'string'
          ? details
          : details?.detail || details?.message || details?.error || details?.title;

        this.deleteError.set(typeof message === 'string' && message.trim() ? message : fallback);
        return;
      }

      dialog.close();
      heading.focus();
      await this.loadUsers();
    } catch {
      this.deleteError.set('Could not delete this user. Please try again.');
    } finally {
      this.deleting.set(false);
    }
  }

  ngOnInit(): void {
    void this.loadUsers();
  }

  async loadUsers(): Promise<void> {
    this.loading.set(true);
    this.error.set('');

    try {
      const response = await fetch('/api/admin/users', { cache: 'no-store' });

      if (!response.ok) {
        this.error.set(
          response.status === 401
            ? 'Your session has expired. Please sign in again.'
            : 'Could not load users.',
        );
        return;
      }

      const users: AdminUser[] = await response.json();
      this.users.set(users);
    } catch {
      this.error.set('Could not load users.');
    } finally {
      this.loading.set(false);
    }
  }
}
