"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { Loading } from "@/components/ui/loading";
import { AlertCircle, ArrowLeft } from "lucide-react";

export default function VisitanteAutoLoginPage() {
  const router = useRouter();
  const { userProfile, loading: authLoading, loginAsVisitor } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const triggered = useRef(false);

  useEffect(() => {
    if (authLoading) return;

    if (userProfile?.ativo && userProfile.role === "VISITANTE") {
      router.replace("/dashboard");
      return;
    }

    if (triggered.current) return;
    triggered.current = true;

    let alive = true;
    loginAsVisitor()
      .then((res) => {
        if (!alive) return;
        if (res.success) {
          router.replace("/dashboard");
        } else {
          setError(res.error || "Não foi possível iniciar o acesso de visitante.");
        }
      })
      .catch(() => {
        if (alive) setError("Não foi possível iniciar o acesso de visitante.");
      });

    return () => {
      alive = false;
    };
  }, [authLoading, userProfile, loginAsVisitor, router]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 dark:bg-zinc-950 p-4 font-sans">
      {error ? (
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-lg dark:border-red-900/60 dark:bg-zinc-900 space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            Erro ao abrir o Modo Visitante
          </h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">{error}</p>
          <button
            type="button"
            onClick={() => router.replace("/login")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Voltar para o Login</span>
          </button>
        </div>
      ) : (
        <Loading message="Entrando no Modo Visitante (Somente Leitura)..." />
      )}
    </div>
  );
}
