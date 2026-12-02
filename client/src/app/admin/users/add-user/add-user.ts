import { Component, inject, signal, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';

@Component({
  selector: 'app-add-user',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './add-user.html',
  styleUrl: './add-user.css'
})
export class AddUser implements OnInit {
  private readonly router = inject(Router);

  readonly roles = signal<string[]>([]);
  readonly loadingRoles = signal(true);
  readonly rolesError = signal('');
  readonly saving = signal(false);
  readonly saveError = signal('');

  readonly form = new FormGroup({
    userName: new FormControl('', {
      nonNullable: true,
      validators: Validators.required
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email]
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: Validators.required
    }),
    role: new FormControl('', {
      nonNullable: true,
      validators: Validators.required
    })
  });

  async ngOnInit(): Promise<void> {
    try {
      const response = await fetch('/api/admin/users/roles');

      if (!response.ok) {
        throw new Error(`Role request failed with status ${response.status}`);
      }

      const roles: string[] = await response.json();
      this.roles.set(roles);
    } catch {
      this.rolesError.set('Could not load roles. Refresh the page to try again.');
    } finally {
      this.loadingRoles.set(false);
    }
  }

  async createUser(): Promise<void> {
    if (this.form.invalid || this.saving()) {
      return;
    }

    this.saving.set(true);
    this.saveError.set('');

    try {
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.form.getRawValue())
      });

      if (response.status !== 201) {
        const problem = (await response.json().catch(() => null)) as {
          errors?: Record<string, string[]>;
        } | null;

        const messages = Object.values(problem?.errors ?? {}).flat();
        this.saveError.set(
          messages.join(' ') || `Could not create the user (HTTP ${response.status}).`
        );
        return;
      }
    } catch {
      this.saveError.set('Could not confirm account creation. Check the Users list before retrying.');
      return;
    } finally {
      this.saving.set(false);
    }

    await this.router.navigate(['/admin/users']);
  }
}
