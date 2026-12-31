import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedClient, getServiceRoleClient } from "@/app/api/lib";
import type { ModuleKey, UserPermissions, UserProfile, UserRole } from "@/types";

const ALL_MODULES: ModuleKey[] = [
  "analisis",
  "patrimonio",
  "flujo_real",
  "flujo_mensual",
  "presupuesto",
  "flujo",
  "prestamos",
  "jubilacion",
  "simuladores",
  "puntos",
  "configuracion",
  "admin",
];

function defaultPermissionsForRole(role: UserRole): UserPermissions {
  const perms: UserPermissions = {};
  for (const m of ALL_MODULES) {
    if (role === "admin") {
      perms[m] = true;
    } else if (role === "miembro") {
      perms[m] = m !== "admin";
    } else {
      perms[m] = m !== "admin" && m !== "configuracion";
    }
  }
  return perms;
}

async function verifyCaller(req: NextRequest) {
  const authClient = getAuthenticatedClient(req);
  const {
    data: { user },
    error,
  } = await authClient.auth.getUser();

  if (error || !user) {
    return { error: NextResponse.json({ error: "No autenticado" }, { status: 401 }) };
  }

  const adminClient = getServiceRoleClient();
  const dbClient = adminClient || authClient;

  // Verificar si existe la tabla user_profiles y si el caller es admin (o bootstrap del primer usuario)
  const { data: profiles, error: tableError } = await dbClient
    .from("user_profiles")
    .select("id, email, nombre, alias, rol, activo, permisos, created_at");

  const tableMissing =
    Boolean(tableError) &&
    (tableError?.code === "42P01" || tableError?.message?.includes("does not exist"));

  if (tableMissing) {
    return {
      user,
      authClient,
      adminClient,
      tableMissing: true,
      isAdmin: true,
      profiles: [] as UserProfile[],
    };
  }

  if (tableError) {
    return {
      error: NextResponse.json({ error: tableError.message }, { status: 500 }),
    };
  }

  const existingProfiles = (profiles || []) as UserProfile[];
  let callerProfile = existingProfiles.find((p) => p.id === user.id || p.email === user.email);

  // Bootstrap: si no hay ningún admin aún, promover al usuario actual como admin
  const hasAnyAdmin = existingProfiles.some((p) => p.rol === "admin");
  if (!callerProfile && !hasAnyAdmin) {
    const bootstrapProfile: UserProfile = {
      id: user.id,
      email: user.email || "",
      nombre: (user.user_metadata?.name as string) || user.email?.split("@")[0] || "Admin",
      alias: "",
      rol: "admin",
      activo: true,
      permisos: defaultPermissionsForRole("admin"),
    };
    await dbClient.from("user_profiles").upsert(
      {
        id: bootstrapProfile.id,
        email: bootstrapProfile.email,
        nombre: bootstrapProfile.nombre,
        alias: bootstrapProfile.alias,
        rol: bootstrapProfile.rol,
        activo: bootstrapProfile.activo,
        permisos: bootstrapProfile.permisos,
      },
      { onConflict: "id" }
    );
    callerProfile = bootstrapProfile;
    existingProfiles.push(bootstrapProfile);
  }

  const isAdmin = callerProfile?.rol === "admin" || !hasAnyAdmin;
  return {
    user,
    authClient,
    adminClient,
    tableMissing: false,
    isAdmin,
    profiles: existingProfiles,
  };
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await verifyCaller(req);
    if ("error" in ctx) return ctx.error;

    const serviceRoleConfigured = Boolean(ctx.adminClient);
    let mergedUsers: UserProfile[] = [];

    if (ctx.adminClient) {
      const { data: authList, error: authErr } = await ctx.adminClient.auth.admin.listUsers({
        perPage: 200,
      });
      if (authErr) {
        return NextResponse.json({ error: authErr.message }, { status: 500 });
      }

      const profileById = new Map(ctx.profiles.map((p) => [p.id, p]));
      const seenIds = new Set<string>();

      for (const au of authList.users || []) {
        seenIds.add(au.id);
        const prof = profileById.get(au.id);
        const role: UserRole = prof?.rol || (au.id === ctx.user.id ? "admin" : "miembro");
        mergedUsers.push({
          id: au.id,
          email: au.email || prof?.email || "",
          nombre: prof?.nombre || (au.user_metadata?.name as string) || au.email?.split("@")[0] || "",
          alias: prof?.alias || (au.user_metadata?.alias as string) || "",
          rol: role,
          activo: prof ? prof.activo : !au.banned_until,
          permisos:
            prof?.permisos && Object.keys(prof.permisos).length > 0
              ? prof.permisos
              : defaultPermissionsForRole(role),
          last_sign_in_at: au.last_sign_in_at ?? null,
          email_confirmed_at: au.email_confirmed_at ?? null,
          created_at: au.created_at ?? prof?.created_at ?? null,
        });
      }

      // Perfiles que pudieran no estar en authList
      for (const p of ctx.profiles) {
        if (!seenIds.has(p.id)) mergedUsers.push(p);
      }
    } else {
      mergedUsers =
        ctx.profiles.length > 0
          ? ctx.profiles
          : [
              {
                id: ctx.user.id,
                email: ctx.user.email || "",
                nombre: (ctx.user.user_metadata?.name as string) || ctx.user.email?.split("@")[0] || "Usuario",
                alias: "",
                rol: "admin",
                activo: true,
                permisos: defaultPermissionsForRole("admin"),
              },
            ];
    }

    return NextResponse.json({
      users: mergedUsers,
      currentUserId: ctx.user.id,
      isAdmin: ctx.isAdmin,
      serviceRoleConfigured,
      tableMissing: ctx.tableMissing,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await verifyCaller(req);
    if ("error" in ctx) return ctx.error;
    if (!ctx.isAdmin) {
      return NextResponse.json({ error: "Solo administradores pueden crear usuarios" }, { status: 403 });
    }

    const body = (await req.json()) as {
      email: string;
      nombre: string;
      alias?: string;
      rol?: UserRole;
      password?: string;
      permisos?: UserPermissions;
    };

    const email = (body.email || "").trim().toLowerCase();
    const nombre = (body.nombre || "").trim();
    const alias = (body.alias || "").trim();
    const rol: UserRole = body.rol || "miembro";
    const permisos = body.permisos || defaultPermissionsForRole(rol);

    if (!email || !nombre) {
      return NextResponse.json({ error: "Email y nombre son obligatorios" }, { status: 400 });
    }

    if (!ctx.adminClient) {
      return NextResponse.json(
        {
          error:
            "Para crear o invitar cuentas en Supabase Auth necesitas configurar SUPABASE_SERVICE_ROLE_KEY en web/.env.local (solo servidor).",
        },
        { status: 400 }
      );
    }

    let createdUserId: string;
    if (body.password && body.password.trim().length >= 6) {
      const { data, error } = await ctx.adminClient.auth.admin.createUser({
        email,
        password: body.password.trim(),
        email_confirm: true,
        user_metadata: { name: nombre, alias, role: rol },
      });
      if (error || !data.user) {
        return NextResponse.json({ error: error?.message || "No se pudo crear el usuario" }, { status: 400 });
      }
      createdUserId = data.user.id;
    } else {
      const { data, error } = await ctx.adminClient.auth.admin.inviteUserByEmail(email, {
        data: { name: nombre, alias, role: rol },
      });
      if (error || !data.user) {
        return NextResponse.json({ error: error?.message || "No se pudo invitar al usuario" }, { status: 400 });
      }
      createdUserId = data.user.id;
    }

    if (!ctx.tableMissing) {
      const { error: profErr } = await ctx.adminClient.from("user_profiles").upsert(
        {
          id: createdUserId,
          email,
          nombre,
          alias,
          rol,
          activo: true,
          permisos,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
      if (profErr) {
        return NextResponse.json({ error: profErr.message }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true, id: createdUserId });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const ctx = await verifyCaller(req);
    if ("error" in ctx) return ctx.error;
    if (!ctx.isAdmin) {
      return NextResponse.json({ error: "Solo administradores pueden modificar usuarios" }, { status: 403 });
    }

    const body = (await req.json()) as Partial<UserProfile> & { id: string; password?: string };
    if (!body.id) {
      return NextResponse.json({ error: "id de usuario requerido" }, { status: 400 });
    }

    const dbClient = ctx.adminClient || ctx.authClient;

    if (!ctx.tableMissing) {
      const { error } = await dbClient.from("user_profiles").upsert(
        {
          id: body.id,
          email: body.email || "",
          nombre: body.nombre || "",
          alias: body.alias || "",
          rol: body.rol || "miembro",
          activo: body.activo !== false,
          permisos: body.permisos || defaultPermissionsForRole(body.rol || "miembro"),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    // Si hay Service Role Key, sincronizar metadata, estado ban/unban y contraseña opcional en Supabase Auth
    if (ctx.adminClient) {
      const updatePayload: Record<string, unknown> = {
        user_metadata: {
          name: body.nombre || "",
          alias: body.alias || "",
          role: body.rol || "miembro",
        },
        ban_duration: body.activo === false ? "876000h" : "none",
      };
      if (body.password && body.password.trim().length >= 6) {
        updatePayload.password = body.password.trim();
      }
      const { error: authUpdateErr } = await ctx.adminClient.auth.admin.updateUserById(
        body.id,
        updatePayload
      );
      if (authUpdateErr) {
        return NextResponse.json({ error: authUpdateErr.message }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await verifyCaller(req);
    if ("error" in ctx) return ctx.error;
    if (!ctx.isAdmin) {
      return NextResponse.json({ error: "Solo administradores pueden eliminar usuarios" }, { status: 403 });
    }

    const { id } = (await req.json()) as { id: string };
    if (!id) {
      return NextResponse.json({ error: "id requerido" }, { status: 400 });
    }
    if (id === ctx.user.id) {
      return NextResponse.json({ error: "No puedes eliminar tu propio usuario activo" }, { status: 400 });
    }

    const dbClient = ctx.adminClient || ctx.authClient;
    if (!ctx.tableMissing) {
      await dbClient.from("user_profiles").delete().eq("id", id);
    }

    if (ctx.adminClient) {
      const { error } = await ctx.adminClient.auth.admin.deleteUser(id);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
