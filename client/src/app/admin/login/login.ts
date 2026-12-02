import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {
  private readonly router = inject(Router);
  private readonly loginUrl = `${environment.apiBaseUrl}/admin/login`;

  readonly form = new FormGroup({
    userName: new FormControl('', {
      nonNullable: true,
      validators: Validators.required
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: Validators.required
    })
  });

  readonly signingIn = signal(false);
  readonly message = signal('');

  async signIn(): Promise<void> {
    if (this.form.invalid || this.signingIn()) return;

    this.signingIn.set(true);
    this.message.set('');

    try {
      const response = await fetch(this.loginUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.form.getRawValue())
      });

      if (response.status === 401) {
        this.message.set('Sign-in failed. Check your username and password.');
        return;
      }

      if (!response.ok) {
        this.message.set(`The login request failed (${response.status}).`);
        return;
      }

      this.form.controls.password.reset();
      await this.router.navigateByUrl('/admin');
    } catch {
      this.message.set('Could not complete sign-in. Check that the API is running.');
    } finally {
      this.signingIn.set(false);
    }
  }
}
