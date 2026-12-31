/**
 * web/app/api/lib.ts — Firebase Admin SDK para API Routes (solo servidor)
 */

import { initializeApp, getApps, getApp, cert, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

interface ServiceAccountJSON {
  project_id?: string;
  projectId?: string;
  client_email?: string;
  clientEmail?: string;
  private_key?: string;
  privateKey?: string;
}

function loadServiceAccount(): ServiceAccountJSON | null {
  // 1. Variable JSON directa o base64 (ideal para Vercel / App Hosting)
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (rawJson) {
    try {
      const text = rawJson.trim().startsWith("{")
        ? rawJson
        : Buffer.from(rawJson, "base64").toString("utf-8");
      return JSON.parse(text) as ServiceAccountJSON;
    } catch (e) {
      console.error("Invalid FIREBASE_SERVICE_ACCOUNT_KEY:", e);
    }
  }

  // 2. Variables individuales (PROJECT_ID + CLIENT_EMAIL + PRIVATE_KEY)
  if (
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY
  ) {
    return {
      project_id:
        process.env.FIREBASE_PROJECT_ID ||
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
        "networth-algam-dev",
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    };
  }

  // 3. Archivo JSON local (ej. GOOGLE_APPLICATION_CREDENTIALS o web/data/firebase-service-account.json)
  const candidates = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    resolve(process.cwd(), "data/firebase-service-account.json"),
    resolve(process.cwd(), "firebase-service-account.json"),
  ].filter(Boolean) as string[];

  for (const filePath of candidates) {
    if (existsSync(filePath)) {
      try {
        return JSON.parse(readFileSync(filePath, "utf-8")) as ServiceAccountJSON;
      } catch (e) {
        console.error("Failed reading Firebase service account file:", filePath, e);
      }
    }
  }

  return null;
}

let cachedApp: App | null = null;

export function getFirebaseAdmin(): { app: App; auth: Auth; db: Firestore } | null {
  if (cachedApp) {
    return { app: cachedApp, auth: getAuth(cachedApp), db: getFirestore(cachedApp) };
  }

  if (getApps().length > 0) {
    cachedApp = getApp();
    return { app: cachedApp, auth: getAuth(cachedApp), db: getFirestore(cachedApp) };
  }

  const sa = loadServiceAccount();
  if (!sa) return null;

  const projectId = sa.project_id || sa.projectId || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "networth-algam-dev";
  const clientEmail = sa.client_email || sa.clientEmail;
  const privateKey = (sa.private_key || sa.privateKey || "").replace(/\\n/g, "\n");

  if (!clientEmail || !privateKey) return null;

  cachedApp = initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey,
    }),
    projectId,
  });

  return { app: cachedApp, auth: getAuth(cachedApp), db: getFirestore(cachedApp) };
}

export async function verifyFirebaseToken(request: Request) {
  const admin = getFirebaseAdmin();
  if (!admin) return { admin: null, decoded: null, error: "Firebase Admin SDK no configurado" };

  const authHeader = request.headers.get("authorization");
  const token = authHeader?.replace(/^Bearer\s+/i, "");
  if (!token) return { admin, decoded: null, error: "No autenticado" };

  try {
    const decoded = await admin.auth.verifyIdToken(token);
    return { admin, decoded, error: null };
  } catch (err) {
    return {
      admin,
      decoded: null,
      error: err instanceof Error ? err.message : "Token inválido",
    };
  }
}
