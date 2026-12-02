import { Component, inject, signal, type OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

interface StaffSession {
  userName: string | null;
  isAdmin: boolean;
}

@Component({
  imports: [RouterLink],
  selector: 'app-panel',
  styleUrl: './panel.css',
  templateUrl: './panel.html',
})
export class Panel implements OnInit {
  private readonly router = inject(Router);

  readonly showAdministration =
    inject(ActivatedRoute).snapshot.data['showAdministration'] === true;

  readonly session = signal<StaffSession | null>(null);
  readonly loadingSession = signal(true);
  readonly sessionError = signal('');
  readonly signingOut = signal(false);
  readonly message = signal('');

  ngOnInit(): void {
    void this.loadSession();
  }

  async loadSession(): Promise<void> {
    this.loadingSession.set(true);
    this.sessionError.set('');

    try {
      const response = await fetch('/api/admin/me', { cache: 'no-store' });

      if (!response.ok) {
        this.sessionError.set('Could not load dashboard access. Please try again.');
        return;
      }

      const session: StaffSession = await response.json();
      this.session.set(session);
    } catch {
      this.sessionError.set('Could not load dashboard access. Please try again.');
    } finally {
      this.loadingSession.set(false);
    }
  }

  async signOut(): Promise<void> {
    if (this.signingOut()) {
      return;
    }

    this.signingOut.set(true);
    this.message.set('');

    try {
      const response = await fetch('/api/admin/logout', {
        method: 'POST',
      });

      if (response.status !== 204 && response.status !== 401) {
        this.message.set('Could not sign out. Please try again.');
        return;
      }

      this.session.set(null);

      const navigated = await this.router.navigateByUrl('/admin/login', {
        replaceUrl: true,
      });

      if (!navigated) {
        this.message.set('You are signed out. Open /admin/login to sign in again.');
      }
    } catch {
      this.message.set('Could not complete sign-out. Please try again.');
    } finally {
      this.signingOut.set(false);
    }
  }
}
