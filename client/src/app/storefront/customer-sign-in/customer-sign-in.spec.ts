import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { CustomerSignIn } from './customer-sign-in';

const base = '/api/customer/auth';
const customer = { id: 'test-id', email: 'customer@example.com', emailConfirmed: true };

function setup(signedIn = false) {
  TestBed.configureTestingModule({
    imports: [CustomerSignIn],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(CustomerSignIn);
  const component = fixture.componentInstance;
  const root: HTMLElement = fixture.nativeElement;
  const request = http.expectOne(base + '/me');
  expect(request.request.withCredentials).toBe(true);
  expect(request.request.transferCache).toBe(false);
  if (signedIn) request.flush(customer);
  else request.flush(null, { status: 401, statusText: 'Unauthorized' });
  fixture.detectChanges();
  function click(label: string) {
    const button = [...root.querySelectorAll('button')].find(b => b.textContent?.trim() === label);
    expect(button).toBeDefined();
    button!.click();
    fixture.detectChanges();
  }
  function submit() {
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    fixture.detectChanges();
  }
  return { http, fixture, component, root, click, submit };
}

afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  TestBed.resetTestingModule();
});

describe('customer sign-in', () => {
  it('validates the email form before posting', () => {
    const { http, root, submit } = setup();
    submit();
    http.expectNone(base + '/login');
    expect(root.textContent).toContain('Enter a valid email address.');
    expect(root.textContent).toContain('Enter your password.');
  });

  it('verifies the session cookie after email sign-in', () => {
    const { http, component, fixture, root, submit } = setup();
    component.emailForm.setValue({ email: customer.email, password: 'test-password' });
    submit();
    const req = http.expectOne(base + '/login');
    expect(req.request.body).toEqual({ email: customer.email, password: 'test-password' });
    expect(req.request.headers.get('X-DasaMode-Request')).toBe('1');
    expect(req.request.withCredentials).toBe(true);
    req.flush(customer);
    http.expectOne(base + '/me').flush(customer);
    fixture.detectChanges();
    expect(root.textContent).toContain('Welcome back');
    expect(root.textContent).toContain(customer.email);
    expect(component.emailForm.controls.password.value).toBe('');
    expect(component.busy()).toBe(false);
  });

  it('handles an incorrect password without revealing account details', () => {
    const { http, component, fixture, root, submit } = setup();
    component.emailForm.setValue({ email: customer.email, password: 'wrong' });
    submit();
    http.expectOne(base + '/login').flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Invalid email or password');
    expect(component.emailForm.controls.password.value).toBe('');
    expect(component.busy()).toBe(false);
  });

  it('does not present sign-in success when the cookie is missing', () => {
    const { http, component, fixture, root, submit } = setup();
    component.emailForm.setValue({ email: customer.email, password: 'test-password' });
    submit();
    http.expectOne(base + '/login').flush(customer);
    http.expectOne(base + '/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Sign-in was not completed');
    expect(root.textContent).not.toContain('Welcome back');
  });

  it('requests and verifies an SMS challenge for the exact linked phone', () => {
    const { http, component, fixture, root, click, submit } = setup();
    click('Mobile number');
    component.phoneForm.setValue({ phoneNumber: '+14165550123' });
    submit();
    const req = http.expectOne(base + '/sms/request');
    expect(req.request.body).toEqual({ phoneNumber: '+14165550123' });
    expect(req.request.headers.get('X-DasaMode-Request')).toBe('1');
    req.flush({ challengeId: 'opaque-challenge', expiresInSeconds: 300 });
    fixture.detectChanges();
    expect(root.textContent).toContain('If this mobile number is linked');
    expect([...root.querySelectorAll('button')].find(b => b.textContent?.includes('Resend code'))?.disabled).toBe(true);
    component.codeForm.setValue({ code: '012345' });
    submit();
    const login = http.expectOne(base + '/sms/login');
    expect(login.request.body).toEqual({ phoneNumber: '+14165550123', challengeId: 'opaque-challenge', code: '012345' });
    login.flush(customer);
    http.expectOne(base + '/me').flush(customer);
    fixture.detectChanges();
    expect(root.textContent).toContain('Welcome back');
  });

  it('keeps the challenge for retry after a rejected SMS code', () => {
    const { http, component, fixture, root, click, submit } = setup();
    click('Mobile number');
    component.phoneForm.setValue({ phoneNumber: '+14165550123' });
    submit();
    http.expectOne(base + '/sms/request').flush({ challengeId: 'challenge', expiresInSeconds: 300 });
    fixture.detectChanges();
    component.codeForm.setValue({ code: '123456' });
    submit();
    http.expectOne(base + '/sms/login').flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(root.textContent).toContain('invalid or expired');
    expect(component.codeForm.controls.code.value).toBe('');
    expect(root.querySelector('#customer-code')).not.toBeNull();
  });

  it('logs out using the customer endpoint and returns to the sign-in form', () => {
    const { http, root, click, fixture } = setup(true);
    click('Sign out');
    const req = http.expectOne(base + '/logout');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('X-DasaMode-Request')).toBe('1');
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(root.textContent).toContain('You have been signed out');
    expect(root.querySelector('#customer-email')).not.toBeNull();
  });

  it('requires a new session check when a sign-in result is uncertain', () => {
    const { http, component, root, click, fixture, submit } = setup();
    component.emailForm.setValue({ email: customer.email, password: 'test-password' });
    submit();
    http.expectOne(base + '/login').flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Sign-in could not be confirmed');
    click('Check session');
    http.expectOne(base + '/me').flush(customer);
    fixture.detectChanges();
    expect(root.textContent).toContain('Welcome back');
  });
});

describe('customer registration and email verification', () => {
  const email = 'new-customer@example.com';
  const password = 'ExampleTest@2026';

  it('does not register when passwords do not match', () => {
    const { http, component, root, click, submit } = setup();
    click('Create an account');
    component.registrationForm.setValue({ email, password, confirmPassword: 'Different@2026' });
    submit();
    http.expectNone(base + '/register');
    expect(root.textContent).toContain('Enter the same password again.');
  });

  it('registers, verifies a token and returns to sign-in without creating a session', () => {
    const { http, component, fixture, root, click, submit } = setup();
    click('Create an account');
    expect(component.dialogTitle()).toBe('Create an account');
    component.registrationForm.setValue({ email, password, confirmPassword: password });
    submit();
    const register = http.expectOne(base + '/register');
    expect(register.request.body).toEqual({ email, password });
    expect(register.request.withCredentials).toBe(true);
    expect(register.request.headers.get('X-DasaMode-Request')).toBe('1');
    register.flush({ email, emailVerificationRequired: true }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();
    expect(component.dialogTitle()).toBe('Verify email');
    expect(component.registrationForm.controls.password.value).toBe('');
    expect(component.verificationForm.controls.email.value).toBe(email);
    expect(root.textContent).toContain('no real email is sent');
    component.verificationForm.controls.token.setValue('encoded_token-123');
    submit();
    const confirm = http.expectOne(base + '/confirm-email');
    expect(confirm.request.body).toEqual({ email, token: 'encoded_token-123' });
    expect(confirm.request.headers.get('X-DasaMode-Request')).toBe('1');
    confirm.flush({ emailConfirmed: true });
    fixture.detectChanges();
    expect(component.dialogTitle()).toBe('Sign in');
    expect(component.emailForm.controls.email.value).toBe(email);
    expect(component.verificationForm.controls.token.value).toBe('');
    expect(root.textContent).toContain('Email verified successfully');
    http.expectNone(base + '/login');
    http.expectNone(base + '/me');
  });

  it('keeps the form usable when the account already exists', () => {
    const { http, component, fixture, root, click, submit } = setup();
    click('Create an account');
    component.registrationForm.setValue({ email, password, confirmPassword: password });
    submit();
    http.expectOne(base + '/register').flush(null, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(root.textContent).toContain('An account could not be created');
    expect(component.registrationForm.controls.password.value).toBe('');
    click('Verify existing email');
    expect(component.verificationForm.controls.email.value).toBe(email);
    expect(component.dialogTitle()).toBe('Verify email');
  });

  it('allows verification and requests a new token without claiming delivery', () => {
    const { http, component, fixture, root, click, submit } = setup();
    click('Verify email');
    component.verificationForm.setValue({ email, token: 'invalid_token' });
    submit();
    http.expectOne(base + '/confirm-email').flush(null, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(root.textContent).toContain('invalid, expired, or already used');
    expect(component.verificationForm.controls.token.value).toBe('');
    click('Request a new token');
    const req = http.expectOne(base + '/request-email-verification');
    expect(req.request.body).toEqual({ email });
    expect(req.request.headers.get('X-DasaMode-Request')).toBe('1');
    req.flush({ message: 'If verification is needed, instructions will be sent.' }, { status: 202, statusText: 'Accepted' });
    fixture.detectChanges();
    expect(root.textContent).toContain('If verification is needed');
  });

  it('offers verification rather than retrying an uncertain registration automatically', () => {
    const { http, component, fixture, root, click, submit } = setup();
    click('Create an account');
    component.registrationForm.setValue({ email, password, confirmPassword: password });
    submit();
    http.expectOne(base + '/register').flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Registration could not be confirmed');
    expect(component.verificationForm.controls.email.value).toBe(email);
    expect(component.registrationForm.controls.password.value).toBe('');
    expect(component.dialogTitle()).toBe('Verify email');
    http.expectNone(base + '/register');
  });
});

describe('password visibility', () => {
  it('reveals and hides the login password without submitting or changing the value', () => {
    const { fixture, component, http, root, click } = setup();
    component.emailForm.controls.password.setValue('Example@2026');
    fixture.detectChanges();
    const input = root.querySelector<HTMLInputElement>('#customer-password')!;
    const eye = root.querySelector<HTMLButtonElement>('[aria-controls="customer-password"]')!;
    expect(input.type).toBe('password');
    expect(eye.getAttribute('aria-label')).toBe('Show password');
    eye.click();
    fixture.detectChanges();
    expect(input.type).toBe('text');
    expect(input.value).toBe('Example@2026');
    expect(eye.getAttribute('aria-label')).toBe('Hide password');
    eye.click();
    fixture.detectChanges();
    expect(input.type).toBe('password');
    http.expectNone(base + '/login');
    eye.click();
    fixture.detectChanges();
    click('Mobile number');
    click('Email');
    expect(root.querySelector<HTMLInputElement>('#customer-password')!.type).toBe('password');
  });

  it('toggles registration and confirmation passwords independently and hides them when leaving', () => {
    const { fixture, root, click, component, http } = setup();
    click('Create an account');
    component.registrationForm.controls.password.setValue('Example@2026');
    component.registrationForm.controls.confirmPassword.setValue('Example@2026');
    fixture.detectChanges();
    const pw = root.querySelector<HTMLInputElement>('#register-password')!;
    const confirm = root.querySelector<HTMLInputElement>('#register-confirm')!;
    root.querySelector<HTMLButtonElement>('[aria-controls="register-password"]')!.click();
    fixture.detectChanges();
    expect(pw.type).toBe('text');
    expect(confirm.type).toBe('password');
    root.querySelector<HTMLButtonElement>('[aria-controls="register-confirm"]')!.click();
    fixture.detectChanges();
    expect(confirm.type).toBe('text');
    expect(confirm.value).toBe('Example@2026');
    http.expectNone(base + '/register');
    click('Back to sign in');
    click('Create an account');
    expect(root.querySelector<HTMLInputElement>('#register-password')!.type).toBe('password');
    expect(root.querySelector<HTMLInputElement>('#register-confirm')!.type).toBe('password');
  });
});
