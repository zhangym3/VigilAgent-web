import React from "react";
import { useAuth } from "../shell/AuthContext";

export const PermGuard: React.FC<{
  perm?: string;
  anyOf?: string[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}> = ({ perm, anyOf, fallback = null, children }) => {
  const { hasPerm, hasAnyPerm } = useAuth();
  const allowed = perm ? hasPerm(perm) : anyOf && anyOf.length > 0 ? hasAnyPerm(...anyOf) : true;
  if (!allowed) return <>{fallback}</>;
  return <>{children}</>;
};
