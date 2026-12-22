import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, interval, Observable, timeout } from 'rxjs';
import { CustomerAuthService, type CustomerSession } from './customer-auth.service';

type SignInMethod = 'email' | 'mobile';
type GuestView = 'signin' | 'register' | 'verify';
type PasswordField = 'login' | 'register' | 'confirm';
type SessionState = 'checking' | 'guest' | 'signed-in' | 'unknown';
interface ActiveChallenge {
  readonly id: string;
  readonly phoneNumber: string;
  readonly expiresAt: number;
  readonly resendAt: number;
}

@Component({
  selector: 'app-customer-sign-in',
  imports: [ReactiveFormsModule],
  providers: [CustomerAuthService],
  templateUrl: './customer-sign-in.html',
  styleUrl: './customer-sign-in.css',
})
export class CustomerSignIn {
  private readonly api = inject(CustomerAuthService);
  private readonly destroyRef = inject(DestroyRef);
  readonly sessionChanged = output<CustomerSession | null>();
  readonly busy = signal(false);
  protected readonly method = signal<SignInMethod>('email');
  protected readonly state = signal<SessionState>('checking');
  readonly guestView = signal<GuestView>('signin');
  protected readonly visiblePasswords = signal<Record<PasswordField, boolean>>({ login: false, register: false, confirm: false });
  readonly dialogTitle = computed(() => this.state() === 'signed-in' ? 'My account'
    : this.guestView() === 'register' ? 'Create an account'
    : this.guestView() === 'verify' ? 'Verify email' : 'Sign in');
  protected readonly customer = signal<CustomerSession | null>(null);
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly challenge = signal<ActiveChallenge | null>(null);
  private readonly now = signal(Date.now());
  protected readonly expiresIn = computed(() => Math.max(0, Math.ceil(((this.challenge()?.expiresAt ?? 0) - this.now()) / 1000)));
  protected readonly resendIn = computed(() => Math.max(0, Math.ceil(((this.challenge()?.resendAt ?? 0) - this.now()) / 1000)));

  readonly emailForm = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(256)] }),
    password: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });
  readonly registrationForm = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(256)] }),
    password: new FormControl('', { nonNullable: true, validators: [
      Validators.required, Validators.minLength(8), Validators.maxLength(128),
      Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^a-zA-Z0-9]).+$/),
    ] }),
    confirmPassword: new FormControl('', { nonNullable: true, validators: Validators.required }),
  }, { validators: group => group.get('password')?.value === group.get('confirmPassword')?.value
    ? null : { passwordMismatch: true } });
  readonly verificationForm = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(256)] }),
    token: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(4096), Validators.pattern(/^[A-Za-z0-9_-]+$/)] }),
  });
  readonly phoneForm = new FormGroup({
    phoneNumber: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^\+[1-9]\d{7,14}$/)] }),
  });
  readonly codeForm = new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^\d{6}$/)] }),
  });

  constructor() {
    interval(1000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.now.set(Date.now()));
    this.checkSession();
  }

  protected togglePassword(field: PasswordField): void {
    if (this.busy()) return;
    this.visiblePasswords.update(current => ({ ...current, [field]: !current[field] }));
  }

  private hidePasswords(): void {
    this.visiblePasswords.set({ login: false, register: false, confirm: false });
  }

  protected openRegistration(): void {
    if (this.busy() || this.state() !== 'guest') return;
    const email = this.emailForm.controls.email.value;
    this.clearGuestSecrets();
    this.registrationForm.reset({ email });
    this.guestView.set('register');
    this.clearMessages();
  }

  protected openVerification(): void {
    if (this.busy() || this.state() !== 'guest') return;
    const email = this.guestView() === 'register'
      ? this.registrationForm.controls.email.value : this.emailForm.controls.email.value;
    this.clearGuestSecrets();
    this.verificationForm.reset({ email });
    this.guestView.set('verify');
    this.clearMessages();
  }

  protected backToSignIn(): void {
    if (this.busy()) return;
    const email = this.guestView() === 'register'
      ? this.registrationForm.controls.email.value : this.verificationForm.controls.email.value;
    this.clearGuestSecrets();
    this.emailForm.reset({ email });
    this.method.set('email');
    this.guestView.set('signin');
    this.clearMessages();
  }

  protected registerCustomer(): void {
    if (this.busy() || this.state() !== 'guest' || this.guestView() !== 'register') return;
    this.registrationForm.markAllAsTouched();
    if (this.registrationForm.invalid) return;
    this.hidePasswords();
    const { email, password } = this.registrationForm.getRawValue();
    const address = email.trim();
    this.clearMessages();
    this.run(this.api.register(address, password), () => {
      this.registrationForm.reset();
      this.verificationForm.reset({ email: address });
      this.guestView.set('verify');
      this.status.set('Your account was created. Verify your email before signing in.');
    }, error => {
      this.registrationForm.controls.password.reset();
      this.registrationForm.controls.confirmPassword.reset();
      if (error instanceof HttpErrorResponse && error.status === 409) {
        this.error.set('An account could not be created with these details. Try signing in or verifying your email.');
      } else if (error instanceof HttpErrorResponse && error.status === 400) {
        this.error.set('Registration was rejected. Check the email address and password requirements.');
      } else if (error instanceof HttpErrorResponse && error.status === 429) {
        this.error.set('Too many attempts. Please wait before registering again.');
      } else {
        // Registration commits before delivery: a failed response may still mean an account exists.
        this.verificationForm.reset({ email: address });
        this.guestView.set('verify');
        this.error.set('Registration could not be confirmed. If your account was created, request a verification token or try signing in.');
      }
    });
  }

  protected resendEmailVerification(): void {
    if (this.busy() || this.state() !== 'guest' || this.guestView() !== 'verify') return;
    const control = this.verificationForm.controls.email;
    control.markAsTouched();
    if (control.invalid) return;
    this.clearMessages();
    this.verificationForm.controls.token.reset();
    this.run(this.api.requestEmailVerification(control.value.trim()), () => {
      this.status.set('If verification is needed, instructions will be sent.');
    }, error => this.error.set(this.requestError(error, 'We couldn’t request verification. Please try again.')));
  }

  protected confirmEmailVerification(): void {
    if (this.busy() || this.state() !== 'guest' || this.guestView() !== 'verify') return;
    this.verificationForm.markAllAsTouched();
    if (this.verificationForm.invalid) return;
    const { email, token } = this.verificationForm.getRawValue();
    this.clearMessages();
    this.run(this.api.confirmEmail(email.trim(), token), response => {
      this.verificationForm.controls.token.reset();
      if (!response?.emailConfirmed) {
        this.error.set('Email verification could not be confirmed. Try signing in or request a new token.');
        return;
      }
      this.verificationForm.reset();
      this.emailForm.reset({ email: email.trim() });
      this.method.set('email');
      this.guestView.set('signin');
      this.status.set('Email verified successfully. You can now sign in.');
    }, error => {
      this.verificationForm.controls.token.reset();
      this.error.set(error instanceof HttpErrorResponse && error.status === 400
        ? 'The verification token is invalid, expired, or already used. Request a new token or try signing in.'
        : this.requestError(error, 'Email verification could not be confirmed. Try signing in or request a new token.'));
    });
  }

  private clearGuestSecrets(): void {
    this.hidePasswords();
    this.emailForm.controls.password.reset();
    this.registrationForm.controls.password.reset();
    this.registrationForm.controls.confirmPassword.reset();
    this.verificationForm.controls.token.reset();
    this.codeForm.reset();
    this.challenge.set(null);
  }

  protected selectMethod(method: SignInMethod): void {
    if (this.busy() || this.method() === method) return;
    this.method.set(method);
    this.hidePasswords();
    this.emailForm.controls.password.reset();
    this.codeForm.reset();
    this.clearMessages();
  }

  refreshSignedInSession(): void {
    if (this.state() === 'signed-in' && !this.busy()) this.checkSession();
  }

  checkSession(): void {
    if (this.busy()) return;
    this.clearMessages();
    this.state.set('checking');
    this.customer.set(null);
    this.run(this.api.me(), customer => this.setSignedIn(customer), error => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.setGuest();
      } else {
        this.state.set('unknown');
        this.sessionChanged.emit(null);
        this.error.set('We couldn’t check your session. Please try again.');
      }
    });
  }

  protected loginEmail(): void {
    if (this.busy() || this.state() !== 'guest') return;
    this.emailForm.markAllAsTouched();
    if (this.emailForm.invalid) return;
    this.hidePasswords();
    const { email, password } = this.emailForm.getRawValue();
    this.clearMessages();
    this.run(this.api.login(email.trim(), password), () => {
      this.emailForm.controls.password.reset();
      this.verifyAfterLogin();
    }, error => {
      this.emailForm.controls.password.reset();
      this.handleLoginError(error, 'Invalid email or password, or the account has not been verified.');
    });
  }

  protected requestCode(): void {
    if (this.busy() || this.state() !== 'guest') return;
    const active = this.challenge();
    if (active && Date.now() < active.resendAt) return;
    this.phoneForm.markAllAsTouched();
    if (this.phoneForm.invalid) return;
    const phoneNumber = this.phoneForm.controls.phoneNumber.value;
    this.clearMessages();
    this.run(this.api.requestSms(phoneNumber), response => {
      const now = Date.now();
      if (!response?.challengeId || !Number.isFinite(response.expiresInSeconds) || response.expiresInSeconds <= 0) {
        this.error.set('We couldn’t start verification. Please try again.');
        return;
      }
      this.now.set(now);
      this.challenge.set({ id: response.challengeId, phoneNumber, expiresAt: now + response.expiresInSeconds * 1000, resendAt: now + 60_000 });
      this.codeForm.reset();
      this.status.set('If this mobile number is linked to an eligible account, a verification code will be sent.');
    }, error => this.error.set(this.requestError(error, 'We couldn’t request a verification code. Please try again.')));
  }

  protected changeNumber(): void {
    if (this.busy()) return;
    // Discard the old challenge; the API still enforces its per-number cooldown.
    this.challenge.set(null);
    this.codeForm.reset();
    this.clearMessages();
  }

  protected loginMobile(): void {
    if (this.busy() || this.state() !== 'guest') return;
    const challenge = this.challenge();
    this.codeForm.markAllAsTouched();
    if (!challenge || this.codeForm.invalid) return;
    if (Date.now() >= challenge.expiresAt) {
      this.now.set(Date.now());
      this.error.set('This code has expired. Request a new code.');
      return;
    }
    const { code } = this.codeForm.getRawValue();
    this.clearMessages();
    this.run(this.api.loginSms(challenge.phoneNumber, challenge.id, code), () => {
      this.codeForm.reset();
      this.verifyAfterLogin();
    }, error => {
      this.codeForm.reset();
      this.handleLoginError(error, 'The verification code is invalid or expired. Try again or request a new code.');
    });
  }

  protected signOut(): void {
    if (this.busy() || this.state() !== 'signed-in') return;
    this.clearMessages();
    this.run(this.api.logout(), () => {
      this.setGuest();
      this.status.set('You have been signed out.');
    }, () => {
      this.customer.set(null);
      this.state.set('unknown');
      this.sessionChanged.emit(null);
      this.error.set('We couldn’t confirm sign-out. Check your session before trying again.');
    });
  }

  private verifyAfterLogin(): void {
    // Confirm the browser actually accepted the HttpOnly customer cookie.
    this.state.set('checking');
    this.api.me().pipe(timeout(15_000), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false))).subscribe({
      next: customer => this.setSignedIn(customer),
      error: error => {
        if (error instanceof HttpErrorResponse && error.status === 401) {
          this.setGuest();
          this.error.set('Sign-in was not completed. Please check that your browser accepts cookies and try again.');
        } else {
          this.state.set('unknown');
          this.sessionChanged.emit(null);
          this.error.set('We couldn’t confirm your session. Check your session before trying again.');
        }
      },
    });
  }

  private run<T>(request: Observable<T>, next: (value: T) => void, failed: (error: unknown) => void): void {
    this.busy.set(true);
    request.pipe(timeout(15_000), takeUntilDestroyed(this.destroyRef),
      finalize(() => { if (this.state() !== 'checking') this.busy.set(false); })).subscribe({
      next,
      error: failed,
    });
  }

  private setSignedIn(customer: CustomerSession): void {
    this.hidePasswords();
    this.guestView.set('signin');
    this.registrationForm.reset();
    this.verificationForm.reset();
    this.customer.set(customer);
    this.state.set('signed-in');
    this.sessionChanged.emit(customer);
    this.emailForm.reset();
    this.phoneForm.reset();
    this.codeForm.reset();
    this.challenge.set(null);
    this.clearMessages();
  }

  private setGuest(): void {
    this.hidePasswords();
    this.guestView.set('signin');
    this.registrationForm.reset();
    this.verificationForm.reset();
    this.customer.set(null);
    this.state.set('guest');
    this.sessionChanged.emit(null);
    this.emailForm.reset();
    this.phoneForm.reset();
    this.codeForm.reset();
    this.challenge.set(null);
  }

  private handleLoginError(error: unknown, invalid: string): void {
    if (error instanceof HttpErrorResponse && [400, 401, 403, 429].includes(error.status)) {
      this.error.set(error.status === 429 ? 'Too many attempts. Please wait before trying again.' : invalid);
    } else {
      this.state.set('unknown');
      this.sessionChanged.emit(null);
      this.error.set('Sign-in could not be confirmed. Check your session before trying again.');
    }
  }

  private requestError(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse && error.status === 429
      ? 'Please wait before requesting another code.' : fallback;
  }

  private clearMessages(): void {
    this.error.set('');
    this.status.set('');
  }
}
