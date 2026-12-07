"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { Loading } from "@/components/ui/loading";
import { Eye, Lock } from "lucide-react";

interface AppLayoutProps {
  children: React.ReactNode;
  pageTitle: string;
  periodFilter?: string;
  setPeriodFilter?: (period: string) => void;
}

export function AppLayout({
  children,
  pageTitle,
  periodFilter,
  setPeriodFilter,
}: AppLayoutProps) {
  const { user, userProfile, isVisitor, loading } = useAuth();
  const router = useRouter();
  const [isOpenMobile, setIsOpenMobile] = useState(false);

  const isAuthenticated = Boolean(user && userProfile?.ativo);

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.push("/login");
    }
  }, [isAuthenticated, loading, router]);

  if (loading || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <Loading message="Verificando autenticação..." />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-zinc-50 font-sans dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <Sidebar isOpenMobile={isOpenMobile} setIsOpenMobile={setIsOpenMobile} />

      <div className="flex flex-1 flex-col transition-all duration-300 lg:pl-64">
        <Header
          pageTitle={pageTitle}
          setIsOpenMobile={setIsOpenMobile}
          periodFilter={periodFilter}
          setPeriodFilter={setPeriodFilter}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {isVisitor && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900 shadow-2xs dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              <div className="flex items-center gap-2 font-semibold">
                <Eye className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  <strong>Modo Visitante (Somente Leitura):</strong> nomes, CPF, CNS, telefone e endereço dos pacientes são substituídos por dados fictícios por privacidade (LGPD). Alterações, cadastros e importações estão bloqueados.
                </span>
              </div>
              <span className="inline-flex items-center gap-1 self-start sm:self-auto rounded-md bg-amber-200/70 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-900 dark:bg-amber-900/70 dark:text-amber-200 shrink-0">
                <Lock className="h-3 w-3" />
                Visualização
              </span>
            </div>
          )}
          {children}
        </main>

        <footer className="border-t border-zinc-200 bg-white py-4 px-6 dark:border-zinc-800 dark:bg-zinc-900 mt-auto">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex flex-col sm:flex-row items-center gap-2 text-center sm:text-left">
              <span className="font-bold text-zinc-800 dark:text-zinc-200">
                Saúde Digital Busca Ativa
              </span>
              <span className="hidden sm:inline">•</span>
              <span>Desenvolvido em Parceria Institucional</span>
            </div>

            <div className="flex items-center gap-4 bg-white px-3 py-1.5 rounded-xl border border-zinc-200 dark:bg-white/95 dark:border-zinc-700">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-prefeitura-pirai.png" alt="Prefeitura de Piraí" className="h-6 w-auto object-contain" />
              <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-300" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-sus.jpg" alt="SUS" className="h-6 w-auto object-contain" />
              <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-300" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-pet-saude.jpg" alt="PET-Saúde" className="h-6 w-auto object-contain" />
              <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-300" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-ugb-ferp.jpg" alt="UGB FERP" className="h-6 w-auto object-contain rounded-xs" />
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
