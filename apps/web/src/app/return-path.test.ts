import { describe, expect, it } from 'vitest';
import { safeReturnPath } from './return-path';

describe('safeReturnPath', () => {
  it('keeps an in-app path with its query', () => {
    expect(safeReturnPath('/admin')).toBe('/admin');
    expect(safeReturnPath('/search?q=j2&minCapacity=20')).toBe('/search?q=j2&minCapacity=20');
    expect(safeReturnPath('/rooms/abc')).toBe('/rooms/abc');
    expect(safeReturnPath('/')).toBe('/');
    expect(safeReturnPath('/events/new?room=1')).toBe('/events/new?room=1');
  });

  it('rejects missing values, external urls, the login page, and protocol-relative paths', () => {
    for (const candidate of [
      undefined,
      null,
      1,
      '',
      'admin',
      'https://evil.example/admin',
      'http://evil.example/admin',
      '//evil.example/admin',
      '///evil.example',
      '/\\evil.example',
      '/login',
      '/login?next=/admin',
      '/login/reset',
      '/admin/../../login',
      '/%2f%2fevil.example',
      '/\n/admin',
    ]) {
      expect(safeReturnPath(candidate)).toBe('/');
    }
  });
});
