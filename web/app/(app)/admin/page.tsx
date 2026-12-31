"use client";

import { useCallback, useEffect, useState } from "react";
import { getAuthHeaders } from "@/lib/data";
import { AdminClient } from "./admin-client";
import type { UserProfile } from "@/types";

export default function AdminPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [isAdmin, setIsAdmin] = useState(true);
  const [serviceRoleConfigured, setServiceRoleConfigured] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadUsers = useCallback(async () => {
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/users", { headers });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo cargar la consola de administración");
      }
      setUsers(data.users || []);
      setCurrentUserId(data.currentUserId || "");
      setIsAdmin(Boolean(data.isAdmin));
      setServiceRoleConfigured(Boolean(data.serviceRoleConfigured));
      setTableMissing(Boolean(data.tableMissing));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          <p className="mt-4 text-muted-foreground">Cargando consola de administración...</p>
        </div>
      </div>
    );
  }

  return (
    <AdminClient
      users={users}
      currentUserId={currentUserId}
      isAdmin={isAdmin}
      serviceRoleConfigured={serviceRoleConfigured}
      tableMissing={tableMissing}
      loadError={error}
      onReload={loadUsers}
    />
  );
}
