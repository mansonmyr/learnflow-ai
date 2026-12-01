import { describe, expect, it } from 'vitest';

import { describeAuthError } from '../src/auth/authService';

describe('describeAuthError', () => {
  it('maps known Firebase auth codes to actionable messages', () => {
    expect(describeAuthError({ code: 'auth/invalid-email' })).toContain('email');
    expect(describeAuthError({ code: 'auth/email-already-in-use' })).toContain(
      'already exists',
    );
    expect(describeAuthError({ code: 'auth/invalid-credential' })).toContain(
      'Incorrect email or password',
    );
    expect(describeAuthError({ code: 'auth/weak-password' })).toContain('6 characters');
    expect(describeAuthError({ code: 'auth/operation-not-allowed' })).toContain(
      'not enabled',
    );
    expect(describeAuthError({ code: 'auth/popup-closed-by-user' })).toContain(
      'cancelled',
    );
    expect(describeAuthError({ code: 'auth/unauthorized-domain' })).toContain(
      'not authorised',
    );
  });

  it('falls back to a generic message for unknown or non-firebase errors', () => {
    expect(describeAuthError(null)).toBe('Sign-in failed. Please try again.');
    expect(describeAuthError(new Error('nope'))).toBe(
      'Sign-in failed. Please try again.',
    );
    expect(describeAuthError({ code: 'auth/some-unknown-code' })).toBe(
      'Sign-in failed. Please try again.',
    );
  });
});
