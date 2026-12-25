import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractResetToken } from '../src/lib/reset-token.ts';

describe('extractResetToken', () => {
  it('returns raw token trimmed', () => {
    assert.equal(extractResetToken('  abc123token  '), 'abc123token');
  });

  it('extracts token query parameter from pasted web reset URL', () => {
    assert.equal(
      extractResetToken('https://givemepic.vercel.app/reset-password?token=abc123token&utm=1'),
      'abc123token',
    );
  });

  it('extracts token query parameter from deep-link scheme URL', () => {
    assert.equal(
      extractResetToken('givemepic://reset-password?token=xyz_987-token'),
      'xyz_987-token',
    );
  });

  it('returns empty string for blank input', () => {
    assert.equal(extractResetToken('   '), '');
  });
});
