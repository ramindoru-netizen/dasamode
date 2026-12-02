import { Component, inject, signal, type OnInit } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

interface UserDetails {
  userName: string | null;
  email: string | null;
  roles: string[];
}

@Component({
  selector: 'app-edit-user',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './edit-user.html',
  styleUrl: './edit-user.css'
})
export class EditUser implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly roles = signal<string[]>([]);
  readonly availableRoles = signal<string[]>([]);
  private initialRole = '';
  readonly saving = signal(false);
  readonly saveError = signal('');

  readonly form = new FormGroup({
    userName: new FormControl('', {
      nonNullable: true,
      validators: Validators.required
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: Validators.email
    }),
    role: new FormControl('', { nonNullable: true })
  });

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');

    if (!id) {
      this.loadError.set('No user ID was provided.');
      this.loading.set(false);
      return;
    }

    try {
      const [response, rolesResponse] = await Promise.all([
        fetch(`/api/admin/users/${encodeURIComponent(id)}`, { cache: 'no-store' }),
        fetch('/api/admin/users/roles', { cache: 'no-store' })
      ]);

      if (!response.ok) {
        this.loadError.set(response.status === 404
          ? 'This user could not be found.'
          : `Could not load the user (HTTP ${response.status}).`);
        return;
      }

      if (!rolesResponse.ok) {
        this.loadError.set(`Could not load roles (HTTP ${rolesResponse.status}).`);
        return;
      }

      const user: UserDetails = await response.json();
      const availableRoles: string[] = await rolesResponse.json();
      this.availableRoles.set(availableRoles);
      this.initialRole = user.roles.length === 1 && availableRoles.includes(user.roles[0])
        ? user.roles[0]
        : '';
      this.form.setValue({
        userName: user.userName ?? '',
        email: user.email ?? '',
        role: this.initialRole
      });
      this.roles.set(user.roles);
    } catch {
      this.loadError.set('Could not load the user. Refresh the page to try again.');
    } finally {
      this.loading.set(false);
    }
  }

  async saveChanges(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');

    if (!id || this.form.invalid || this.form.pristine || this.saving()) {
      return;
    }

    this.saving.set(true);
    this.saveError.set('');

    try {
      const { userName, email, role } = this.form.getRawValue();
      const response = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userName: userName.trim(),
          email: email.trim() || null,
          role: role && role !== this.initialRole ? role : null
        })
      });

      if (response.status !== 204) {
        const problem = (await response.json().catch(() => null)) as {
          errors?: Record<string, string[]>;
          message?: string;
        } | null;

        const messages = Object.values(problem?.errors ?? {}).flat();
        this.saveError.set(
          messages.join(' ') || problem?.message || `Could not save changes (HTTP ${response.status}).`
        );
        return;
      }

      this.form.markAsPristine();
    } catch {
      this.saveError.set('Could not confirm the update. Check the Users list before retrying.');
      return;
    } finally {
      this.saving.set(false);
    }

    await this.router.navigate(['/admin/users']);
  }
}
