"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signOut, getUser } from "@/lib/auth";
import { LogOut, User } from "lucide-react";

interface AuthUser {
  id: string;
  email: string;
  user_metadata?: {
    name?: string;
    role?: string;
  };
}

export function UserMenu() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      try {
        const currentUser = await getUser();
        setUser(currentUser);
      } catch (error) {
        console.error("Error loading user:", error);
      } finally {
        setLoading(false);
      }
    }

    loadUser();
  }, []);

  const handleLogout = async () => {
    try {
      await signOut();
      router.push("/auth");
    } catch (error) {
      console.error("Error logging out:", error);
    }
  };

  if (loading || !user) return null;

  return (
    <div className="border-t border-border p-3 space-y-2">
      <div className="flex items-center gap-2.5 px-2 py-1 text-sm">
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-primary shrink-0">
          <User className="w-3.5 h-3.5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-foreground truncate">
            {user.user_metadata?.name || user.email.split("@")[0]}
          </p>
          <p className="text-[11px] text-muted-foreground truncate">{user.email}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleLogout}
        className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors cursor-pointer"
      >
        <LogOut className="w-3.5 h-3.5" />
        Cerrar sesión
      </button>
    </div>
  );
}
