import { NextRequest, NextResponse } from "next/server";
import { verifyFirebaseToken } from "@/app/api/lib";
import type { ModuleKey, UserPermissions, UserProfile, UserRole } from "@/types";

const USERS_COL = "users";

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
    if (role === "admin") perms[m] = true;
    else if (role === "miembro") perms[m] = m !== "admin";
    else perms[m] = m !== "admin" && m !== "configuracion";
  }
  return perms;
}

async function verifyCaller(req: NextRequest) {
  const { admin, decoded, error } = await verifyFirebaseToken(req);

  if (!admin) {
    return {
      unconfigured: true as const,
      errorMessage: error || "Firebase Admin SDK no configurado",
    };
  }

  if (!decoded) {
    return {
      response: NextResponse.json({ error: error || "No autenticado" }, { status: 401 }),
    };
  }

  const usersSnap = await admin.db.collection(USERS_COL).get();
  const profiles: UserProfile[] = usersSnap.docs.map((d) => {
    const r = d.data();
    const role = (r.rol as UserRole) || "miembro";
    return {
      id: d.id,
      email: String(r.email || ""),
      nombre: String(r.fullName || r.nombre || ""),
      alias: String(r.alias || ""),
      rol: role,
      activo: r.approved !== undefined ? Boolean(r.approved) : r.activo !== false,
      permisos:
        r.permisos && Object.keys(r.permisos).length > 0
          ? (r.permisos as UserPermissions)
          : defaultPermissionsForRole(role),
      created_at: r.created_at ?? null,
    };
  });

  const hasAnyAdmin = profiles.some((p) => p.rol === "admin");
  const callerProfile = profiles.find((p) => p.id === decoded.uid);

  // Bootstrap automático: si ningún usuario tiene rol admin aún, promover al usuario actual manteniendo approved/fullName
  if (!hasAnyAdmin) {
    const existingDoc = callerProfile;
    const bootstrap: UserProfile = {
      id: decoded.uid,
      email: existingDoc?.email || decoded.email || "",
      nombre: existingDoc?.nombre || decoded.name || decoded.email?.split("@")[0] || "Admin",
      alias: existingDoc?.alias || "",
      rol: "admin",
      activo: true,
      permisos: defaultPermissionsForRole("admin"),
      created_at: existingDoc?.created_at || new Date().toISOString(),
    };
    await admin.db
      .collection(USERS_COL)
      .doc(decoded.uid)
      .set(
        {
          email: bootstrap.email,
          fullName: bootstrap.nombre,
          approved: true,
          rol: "admin",
          alias: bootstrap.alias,
          permisos: bootstrap.permisos,
        },
        { merge: true }
      );
    if (existingDoc) {
      existingDoc.rol = "admin";
      existingDoc.permisos = bootstrap.permisos;
    } else {
      profiles.push(bootstrap);
    }
  }

  const isAdmin = (callerProfile?.rol === "admin") || !hasAnyAdmin;
  return { admin, decoded, profiles, isAdmin };
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await verifyCaller(req);
    if ("unconfigured" in ctx) {
      return NextResponse.json({
        users: [],
        currentUserId: "",
        isAdmin: true,
        serviceRoleConfigured: false,
        tableMissing: false,
      });
    }
    if ("response" in ctx) return ctx.response;

    const listResult = await ctx.admin.auth.listUsers(200);
    const profileById = new Map(ctx.profiles.map((p) => [p.id, p]));
    const seen = new Set<string>();
    const merged: UserProfile[] = [];

    for (const u of listResult.users) {
      seen.add(u.uid);
      const prof = profileById.get(u.uid);
      const role: UserRole = prof?.rol || (u.uid === ctx.decoded.uid ? "admin" : "miembro");
      merged.push({
        id: u.uid,
        email: u.email || prof?.email || "",
        nombre: prof?.nombre || u.displayName || u.email?.split("@")[0] || "",
        alias: prof?.alias || "",
        rol: role,
        activo: prof ? prof.activo && !u.disabled : !u.disabled,
        permisos:
          prof?.permisos && Object.keys(prof.permisos).length > 0
            ? prof.permisos
            : defaultPermissionsForRole(role),
        last_sign_in_at: u.metadata.lastSignInTime || null,
        email_confirmed_at: u.emailVerified ? u.metadata.creationTime : null,
        created_at: u.metadata.creationTime || prof?.created_at || null,
      });
    }

    for (const p of ctx.profiles) {
      if (!seen.has(p.id)) merged.push(p);
    }

    return NextResponse.json({
      users: merged,
      currentUserId: ctx.decoded.uid,
      isAdmin: ctx.isAdmin,
      serviceRoleConfigured: true,
      tableMissing: false,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await verifyCaller(req);
    if ("unconfigured" in ctx) {
      return NextResponse.json(
        {
          error:
            "Configura FIREBASE_SERVICE_ACCOUNT_KEY (o web/data/firebase-service-account.json) para crear usuarios en Firebase Auth.",
        },
        { status: 400 }
      );
    }
    if ("response" in ctx) return ctx.response;
    if (!ctx.isAdmin) {
      return NextResponse.json(
        { error: "Solo administradores pueden crear usuarios" },
        { status: 403 }
      );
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
    const password = (body.password || "").trim();

    if (!email || !nombre) {
      return NextResponse.json({ error: "Email y nombre son obligatorios" }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "En Firebase Auth la contraseña inicial debe tener al menos 6 caracteres" },
        { status: 400 }
      );
    }

    const created = await ctx.admin.auth.createUser({
      email,
      password,
      displayName: nombre,
      emailVerified: true,
      disabled: false,
    });

    await ctx.admin.auth.setCustomUserClaims(created.uid, { role: rol });

    await ctx.admin.db
      .collection(USERS_COL)
      .doc(created.uid)
      .set({
        email,
        fullName: nombre,
        approved: true,
        alias,
        rol,
        permisos,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

    return NextResponse.json({ ok: true, id: created.uid });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const ctx = await verifyCaller(req);
    if ("unconfigured" in ctx) {
      return NextResponse.json(
        { error: "Firebase Admin SDK no configurado en el servidor" },
        { status: 400 }
      );
    }
    if ("response" in ctx) return ctx.response;
    if (!ctx.isAdmin) {
      return NextResponse.json(
        { error: "Solo administradores pueden modificar usuarios" },
        { status: 403 }
      );
    }

    const body = (await req.json()) as Partial<UserProfile> & { id: string; password?: string };
    if (!body.id) {
      return NextResponse.json({ error: "id de usuario requerido" }, { status: 400 });
    }

    const rol: UserRole = body.rol || "miembro";
    const activo = body.activo !== false;

    const updatePayload: {
      displayName?: string;
      disabled?: boolean;
      password?: string;
    } = {
      displayName: body.nombre || undefined,
      disabled: !activo,
    };
    if (body.password && body.password.trim().length >= 6) {
      updatePayload.password = body.password.trim();
    }

    await ctx.admin.auth.updateUser(body.id, updatePayload);
    await ctx.admin.auth.setCustomUserClaims(body.id, { role: rol });

    await ctx.admin.db
      .collection(USERS_COL)
      .doc(body.id)
      .set(
        {
          email: body.email || "",
          fullName: body.nombre || "",
          approved: activo,
          alias: body.alias || "",
          rol,
          permisos: body.permisos || defaultPermissionsForRole(rol),
          updated_at: new Date().toISOString(),
        },
        { merge: true }
      );

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await verifyCaller(req);
    if ("unconfigured" in ctx) {
      return NextResponse.json(
        { error: "Firebase Admin SDK no configurado en el servidor" },
        { status: 400 }
      );
    }
    if ("response" in ctx) return ctx.response;
    if (!ctx.isAdmin) {
      return NextResponse.json(
        { error: "Solo administradores pueden eliminar usuarios" },
        { status: 403 }
      );
    }

    const { id } = (await req.json()) as { id: string };
    if (!id) {
      return NextResponse.json({ error: "id requerido" }, { status: 400 });
    }
    if (id === ctx.decoded.uid) {
      return NextResponse.json(
        { error: "No puedes eliminar tu propio usuario activo" },
        { status: 400 }
      );
    }

    await ctx.admin.db.collection(USERS_COL).doc(id).delete();
    await ctx.admin.auth.deleteUser(id);

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
