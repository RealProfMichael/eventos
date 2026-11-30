import { describe, expect, it } from 'vitest';
import { pageTitle } from './navigation';

describe('pageTitle', () => {
  it('names the current page', () => {
    expect(pageTitle('/')).toBe('Přehled – EventOS');
    expect(pageTitle('/calendar')).toBe('Kalendář – EventOS');
    expect(pageTitle('/approvals')).toBe('Schvalování – EventOS');
  });

  it('uses the parent page for nested routes', () => {
    expect(pageTitle('/events/abc')).toBe('Akce – EventOS');
    expect(pageTitle('/rooms/abc')).toBe('Budovy a místnosti – EventOS');
  });

  it('falls back to the app name for unknown routes', () => {
    expect(pageTitle('/eventsx')).toBe('EventOS');
    expect(pageTitle('/neexistuje')).toBe('EventOS');
  });
});
