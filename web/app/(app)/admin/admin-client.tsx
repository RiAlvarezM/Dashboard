"use client";

import { useState } from "react";
import type { ModuleKey, UserPermissions, UserProfile, UserRole } from "@/types";
import { getAuthHeaders } from "@/lib/data";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  ShieldCheck,
  UserPlus,
  Pencil,
  Trash2,
  AlertTriangle,
  KeyRound,
  CheckCircle2,
  UserX,
  UserCheck,
} from "lucide-react";

interface Props {
  users: UserProfile[];
  currentUserId: string;
  isAdmin: boolean;
  serviceRoleConfigured: boolean;
  tableMissing: boolean;
  loadError: string | null;
  onReload: () => Promise<void>;
}

const MODULE_LIST: { key: ModuleKey; label: string }[] = [
  { key: "analisis", label: "Análisis" },
  { key: "patrimonio", label: "Patrimonio" },
  { key: "flujo_real", label: "Día a Día / Flujo Real" },
  { key: "flujo_mensual", label: "Flujo Mensual" },
  { key: "presupuesto", label: "Presupuesto" },
  { key: "flujo", label: "Flujo Anual" },
  { key: "prestamos", label: "Préstamos" },
  { key: "jubilacion", label: "Jubilación" },
  { key: "simuladores", label: "Simuladores" },
  { key: "puntos", label: "Puntos & Millas" },
  { key: "configuracion", label: "Configuración" },
  { key: "admin", label: "Consola Admin" },
];

function roleDefaults(role: UserRole): UserPermissions {
  const out: UserPermissions = {};
  for (const m of MODULE_LIST) {
    if (role === "admin") out[m.key] = true;
    else if (role === "miembro") out[m.key] = m.key !== "admin";
    else out[m.key] = m.key !== "admin" && m.key !== "configuracion";
  }
  return out;
}

const ROLE_BADGE: Record<UserRole, { label: string; variant: "default" | "secondary" | "outline" }> = {
  admin: { label: "Administrador", variant: "default" },
  miembro: { label: "Miembro", variant: "secondary" },
  lectura: { label: "Solo Lectura", variant: "outline" },
};

export function AdminClient({
  users,
  currentUserId,
  isAdmin,
  serviceRoleConfigured,
  tableMissing,
  loadError,
  onReload,
}: Props) {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form state
  const [email, setEmail] = useState("");
  const [nombre, setNombre] = useState("");
  const [alias, setAlias] = useState("");
  const [rol, setRol] = useState<UserRole>("miembro");
  const [activo, setActivo] = useState(true);
  const [password, setPassword] = useState("");
  const [permisos, setPermisos] = useState<UserPermissions>(roleDefaults("miembro"));

  const openCreate = () => {
    setEditingUser(null);
    setEmail("");
    setNombre("");
    setAlias("");
    setRol("miembro");
    setActivo(true);
    setPassword("");
    setPermisos(roleDefaults("miembro"));
    setModalOpen(true);
  };

  const openEdit = (u: UserProfile) => {
    setEditingUser(u);
    setEmail(u.email);
    setNombre(u.nombre);
    setAlias(u.alias);
    setRol(u.rol);
    setActivo(u.activo);
    setPassword("");
    setPermisos({ ...roleDefaults(u.rol), ...(u.permisos || {}) });
    setModalOpen(true);
  };

  const handleRoleChange = (nextRole: UserRole) => {
    setRol(nextRole);
    setPermisos(roleDefaults(nextRole));
  };

  const togglePerm = (key: ModuleKey) => {
    setPermisos((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async () => {
    if (!email.trim() || !nombre.trim()) {
      toast.error("Campos requeridos", "Ingresa el nombre y el correo electrónico.");
      return;
    }

    setSaving(true);
    try {
      const headers = {
        "Content-Type": "application/json",
        ...(await getAuthHeaders()),
      };

      const res = await fetch("/api/admin/users", {
        method: editingUser ? "PUT" : "POST",
        headers,
        body: JSON.stringify(
          editingUser
            ? {
                id: editingUser.id,
                email: email.trim(),
                nombre: nombre.trim(),
                alias: alias.trim(),
                rol,
                activo,
                permisos,
                ...(password.trim() ? { password: password.trim() } : {}),
              }
            : {
                email: email.trim(),
                nombre: nombre.trim(),
                alias: alias.trim(),
                rol,
                permisos,
                ...(password.trim() ? { password: password.trim() } : {}),
              }
        ),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al guardar usuario");

      await onReload();
      setModalOpen(false);
      toast.success(
        editingUser ? "Usuario actualizado" : "Usuario creado",
        editingUser
          ? `Se actualizaron el rol y permisos de ${nombre}.`
          : password.trim()
          ? `Cuenta creada para ${email} con contraseña asignada.`
          : `Se envió invitación por correo a ${email}.`
      );
    } catch (err) {
      toast.error("Error en gestión de usuario", err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleActive = async (u: UserProfile) => {
    if (u.id === currentUserId) {
      toast.error("Acción bloqueada", "No puedes desactivar tu propio usuario.");
      return;
    }
    try {
      const headers = {
        "Content-Type": "application/json",
        ...(await getAuthHeaders()),
      };
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers,
        body: JSON.stringify({ ...u, activo: !u.activo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo cambiar estado");
      await onReload();
      toast.success(u.activo ? "Usuario desactivado" : "Usuario reactivado", u.email);
    } catch (err) {
      toast.error("Error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const headers = {
        "Content-Type": "application/json",
        ...(await getAuthHeaders()),
      };
      const res = await fetch("/api/admin/users", {
        method: "DELETE",
        headers,
        body: JSON.stringify({ id: deleteTarget.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo eliminar el usuario");
      await onReload();
      toast.success("Usuario eliminado", deleteTarget.email);
      setDeleteTarget(null);
    } catch (err) {
      toast.error("Error al eliminar", err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = users.filter((u) => u.activo).length;
  const adminCount = users.filter((u) => u.rol === "admin").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Consola de Administración"
        description="Gestión de usuarios, roles, estado de cuenta y permisos por módulo"
      >
        {isAdmin && (
          <Button onClick={openCreate}>
            <UserPlus className="h-4 w-4" />
            Nuevo Usuario
          </Button>
        )}
      </PageHeader>

      {loadError && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="py-3 text-sm text-destructive">{loadError}</CardContent>
        </Card>
      )}

      {!isAdmin && (
        <Card className="border-warning/40 bg-warning/5">
          <CardContent className="py-4 flex items-center gap-3 text-sm">
            <ShieldCheck className="h-5 w-5 text-warning shrink-0" />
            <span>
              Tu cuenta tiene rol sin privilegios de administración. Puedes ver tu perfil pero solo un <strong>Administrador</strong> puede crear o editar usuarios.
            </span>
          </CardContent>
        </Card>
      )}

      {(tableMissing || !serviceRoleConfigured) && (
        <Card className="border-warning/40 bg-warning/5">
          <CardContent className="py-4 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <AlertTriangle className="h-4 w-4 text-warning" />
              Configuración pendiente para administración completa con Supabase Auth
            </div>
            {tableMissing && (
              <p className="text-muted-foreground">
                1. Ejecuta <code className="text-foreground">web/db/schema-supabase.sql</code> en Supabase SQL Editor para crear la tabla <code className="text-warning">user_profiles</code>.
              </p>
            )}
            {!serviceRoleConfigured && (
              <p className="text-muted-foreground">
                2. Agrega <code className="text-warning">SUPABASE_SERVICE_ROLE_KEY=tu-service-role-key</code> en <code className="text-foreground">web/.env.local</code> (y en las variables de entorno del servidor en producción — nunca con prefijo <code className="text-foreground">NEXT_PUBLIC_</code>) para habilitar crear, invitar, desactivar y eliminar cuentas de Supabase Auth desde esta consola.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total Usuarios" value={String(users.length)} subValue="registrados" />
        <StatCard label="Activos" value={String(activeCount)} valueClassName="text-positive" subValue="con acceso" />
        <StatCard label="Administradores" value={String(adminCount)} valueClassName="text-primary" subValue="control total" />
        <StatCard
          label="Auth Admin API"
          value={serviceRoleConfigured ? "Conectada" : "Pendiente"}
          valueClassName={serviceRoleConfigured ? "text-positive" : "text-warning"}
          subValue={serviceRoleConfigured ? "Service Role activa" : "Falta SERVICE_ROLE_KEY"}
        />
      </div>

      {/* Users table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Usuarios y Permisos ({users.length})
          </CardTitle>
          <CardDescription>
            Asigna roles, alias familiares (ej. R.A., G.G.) y qué módulos puede ver cada usuario.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-4 py-2.5 text-left font-medium text-muted-foreground text-xs">Usuario</th>
                  <th className="px-4 py-2.5 text-left font-medium text-muted-foreground text-xs">Alias</th>
                  <th className="px-4 py-2.5 text-left font-medium text-muted-foreground text-xs">Rol</th>
                  <th className="px-4 py-2.5 text-left font-medium text-muted-foreground text-xs">Estado</th>
                  <th className="px-4 py-2.5 text-left font-medium text-muted-foreground text-xs">Módulos</th>
                  <th className="px-4 py-2.5 text-left font-medium text-muted-foreground text-xs">Último Acceso</th>
                  <th className="px-4 py-2.5 text-right font-medium text-muted-foreground text-xs">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {users.map((u) => {
                  const enabledModules = MODULE_LIST.filter((m) => u.permisos?.[m.key]).length;
                  const roleInfo = ROLE_BADGE[u.rol] || ROLE_BADGE.miembro;
                  const isSelf = u.id === currentUserId;

                  return (
                    <tr key={u.id} className={`hover:bg-accent/30 transition-colors ${!u.activo ? "opacity-55" : ""}`}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div>
                            <p className="font-medium text-foreground">
                              {u.nombre || "Sin nombre"}
                              {isSelf && (
                                <Badge variant="outline" className="ml-2 text-[10px]">
                                  Tú
                                </Badge>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">
                        {u.alias || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={roleInfo.variant}>{roleInfo.label}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        {u.activo ? (
                          <Badge variant="positive" className="gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Activo
                          </Badge>
                        ) : (
                          <Badge variant="negative">Desactivado</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                        {enabledModules} / {MODULE_LIST.length}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {u.last_sign_in_at ? formatDate(u.last_sign_in_at) : "Sin acceso aún"}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isAdmin && (
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openEdit(u)}
                              title="Editar usuario y permisos"
                              aria-label="Editar usuario"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            {!isSelf && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => handleQuickToggleActive(u)}
                                  title={u.activo ? "Desactivar acceso" : "Reactivar acceso"}
                                  aria-label={u.activo ? "Desactivar usuario" : "Reactivar usuario"}
                                >
                                  {u.activo ? (
                                    <UserX className="h-3.5 w-3.5 text-warning" />
                                  ) : (
                                    <UserCheck className="h-3.5 w-3.5 text-positive" />
                                  )}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => setDeleteTarget(u)}
                                  className="hover:text-destructive"
                                  title="Eliminar usuario"
                                  aria-label="Eliminar usuario"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal: Create / Edit User */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingUser ? "Editar Usuario y Permisos" : "Crear / Invitar Usuario"}</DialogTitle>
            <DialogDescription>
              {editingUser
                ? "Ajusta el rol, estado y módulos habilitados para este usuario."
                : "Si asignas una contraseña inicial (mín. 6 caracteres), la cuenta se crea lista para ingresar; si la dejas vacía, Supabase enviará un correo de invitación."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Nombre completo</Label>
                <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="ej. Graciela G." className="h-9 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Alias / Iniciales (opcional)</Label>
                <Input value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="ej. G.G. o R.A." className="h-9 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Email</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={Boolean(editingUser)}
                  placeholder="usuario@correo.com"
                  className="h-9 mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Rol</Label>
                <Select value={rol} onValueChange={(v) => handleRoleChange(v as UserRole)}>
                  <SelectTrigger className="h-9 mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Administrador (control total)</SelectItem>
                    <SelectItem value="miembro">Miembro (operación y edición)</SelectItem>
                    <SelectItem value="lectura">Solo Lectura (consulta)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs flex items-center gap-1">
                  <KeyRound className="h-3 w-3" />
                  {editingUser ? "Nueva Contraseña (opcional)" : "Contraseña Inicial (opcional)"}
                </Label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editingUser ? "Dejar vacío para no cambiar" : "Vacío = enviar invitación por email"}
                  className="h-9 mt-1"
                />
              </div>
              {editingUser && (
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activo}
                      onChange={(e) => setActivo(e.target.checked)}
                      disabled={editingUser.id === currentUserId}
                      className="h-4 w-4 accent-primary"
                    />
                    Cuenta activa
                  </label>
                </div>
              )}
            </div>

            {/* Matriz de permisos por módulo */}
            <div className="border-t border-border pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Permisos por Módulo
                </Label>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 text-[11px]"
                    onClick={() => setPermisos(roleDefaults("admin"))}
                  >
                    Marcar todos
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 text-[11px]"
                    onClick={() => setPermisos(roleDefaults("lectura"))}
                  >
                    Solo consulta
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {MODULE_LIST.map((m) => (
                  <label
                    key={m.key}
                    className="flex items-center gap-2 rounded-lg border border-border bg-accent/20 px-3 py-2 text-xs cursor-pointer hover:bg-accent/40 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(permisos[m.key])}
                      onChange={() => togglePerm(m.key)}
                      className="h-3.5 w-3.5 accent-primary"
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? "Guardando..." : editingUser ? "Guardar Cambios" : "Crear Usuario"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Eliminar usuario"
        description={`¿Seguro que deseas eliminar permanentemente la cuenta de ${deleteTarget?.email}? Esta acción revocará su acceso de inmediato.`}
        confirmLabel="Eliminar cuenta"
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
