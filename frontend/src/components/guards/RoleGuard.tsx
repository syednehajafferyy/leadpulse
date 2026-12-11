import type { ReactNode } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../types/api';

export interface RoleGuardProps {
  readonly allowedRoles: ReadonlyArray<UserRole>;
  readonly children?: ReactNode;
}

export function RoleGuard({ allowedRoles, children }: RoleGuardProps): React.JSX.Element {
  const { user, isAuthenticated } = useAuth();

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

export interface CanProps {
  readonly roles: ReadonlyArray<UserRole>;
  readonly children: ReactNode;
  readonly fallback?: ReactNode;
}

export function Can({ roles, children, fallback = null }: CanProps): React.JSX.Element | null {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) {
    return fallback ? <>{fallback}</> : null;
  }
  return <>{children}</>;
}

