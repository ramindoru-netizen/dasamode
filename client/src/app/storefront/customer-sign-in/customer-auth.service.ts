import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

export interface CustomerSession {
  readonly id: string;
  readonly email: string;
  readonly emailConfirmed: boolean;
}

export interface SmsChallenge {
  readonly challengeId: string;
  readonly expiresInSeconds: number;
}

@Injectable()
export class CustomerAuthService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/customer/auth';
  private readonly options = {
    withCredentials: true,
    headers: { 'X-DasaMode-Request': '1' },
    transferCache: false as const,
  };

  register(email: string, password: string) {
    return this.http.post<{ email: string; emailVerificationRequired: boolean }>(
      `${this.base}/register`, { email, password }, this.options);
  }

  requestEmailVerification(email: string) {
    return this.http.post<{ message: string }>(
      `${this.base}/request-email-verification`, { email }, this.options);
  }

  confirmEmail(email: string, token: string) {
    return this.http.post<{ emailConfirmed: boolean }>(
      `${this.base}/confirm-email`, { email, token }, this.options);
  }

  login(email: string, password: string) {
    return this.http.post<CustomerSession>(`${this.base}/login`, { email, password }, this.options);
  }

  requestSms(phoneNumber: string) {
    return this.http.post<SmsChallenge>(`${this.base}/sms/request`, { phoneNumber }, this.options);
  }

  loginSms(phoneNumber: string, challengeId: string, code: string) {
    return this.http.post<CustomerSession>(`${this.base}/sms/login`, { phoneNumber, challengeId, code }, this.options);
  }

  me() {
    return this.http.get<CustomerSession>(`${this.base}/me`, {
      withCredentials: true,
      transferCache: false,
      headers: { 'Cache-Control': 'no-cache' },
    });
  }

  logout() {
    return this.http.post<void>(`${this.base}/logout`, {}, this.options);
  }
}
