import type { Role } from '@eventos/shared';
import type { ReactNode } from 'react';
import { useAuth } from '@/lib/auth';

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { hasRole } = useAuth();
  if (!hasRole(...roles))
    return (
      <div role="alert">
        <h1 className="text-2xl font-semibold">Přístup není povolen</h1>
        <p className="mt-2">Pro tuto stránku nemáte oprávnění.</p>
      </div>
    );
  return children;
}
