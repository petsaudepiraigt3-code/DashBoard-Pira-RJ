"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/context/auth-context";
import { db } from "@/lib/store/documents";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { doc, getDoc, getDocs, collection } from "@/lib/store/documents";
import { useRouter } from "next/navigation";
import { HeartPulse, Lock, Mail, AlertCircle, Loader2, Eye, QrCode } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { VisitorQrModal } from "@/components/ui/visitor-qr-modal";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const router = useRouter();
  const { userProfile, unauthorizedMessage, loading: authLoading, loginWithDevCredentials, loginAsVisitor } = useAuth();
  useEffect(() => {
    if (userProfile?.ativo) {
      router.replace('/dashboard');
    } else if (loading && !authLoading && unauthorizedMessage) {
      setError(unauthorizedMessage);
      setLoading(false);
    }
  }, [userProfile, unauthorizedMessage, authLoading, loading, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    // 1. Autenticar no Supabase Auth (gera sessão JWT real para o RLS do banco)
    if (isSupabaseConfigured) {
      try {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('dev_auth_logged');
        }
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });
        if (authError || !data.user) {
          if (cleanEmail === 'visitante@dcntsaude.gov.br' && (cleanPassword === 'Admin@123456' || cleanPassword === 'Visitante123!')) {
            const visitorRes = await loginAsVisitor();
            if (visitorRes.success) {
              router.replace('/dashboard');
              return;
            }
          }
          setError(
            authError?.message?.toLowerCase().includes('invalid')
              ? 'E-mail ou senha inválidos no Supabase Auth. Se for uma conta recém-criada ou de teste, verifique o cadastro em Configurações > Usuários.'
              : authError?.message || 'E-mail ou senha inválidos.'
          );
          setLoading(false);
          return;
        }

        let p: Record<string, any> | null = null;
        try {
          const profile = await getDoc(doc(db, 'usuarios', data.user.id));
          if (profile.exists()) p = profile.data();
        } catch {
          // Seguir para fallback
        }
        if (!p || !p.perfil) {
          try {
            const { data: resolvedProfile } = await supabase.rpc('resolve_my_profile');
            if (resolvedProfile && typeof resolvedProfile === 'object' && !Array.isArray(resolvedProfile) && (resolvedProfile as any).perfil) {
              p = resolvedProfile as Record<string, any>;
            }
          } catch {
            // Ignorar falha de RPC e tentar leitura da coleção
          }
        }
        if (!p || !p.perfil) {
          const userDocs = await getDocs(collection(db, 'usuarios'));
          const matchedDoc = userDocs.docs.find((d) => {
            const dData = d.data();
            return (
              d.id === data.user.id ||
              dData.uid === data.user.id ||
              dData.authUid === data.user.id ||
              String(dData.email || '').trim().toLowerCase() === cleanEmail
            );
          });
          if (matchedDoc) p = matchedDoc.data();
        }
        const roleNorm = String(p?.perfil || '').trim().toUpperCase();
        if (p && p.ativo !== false && ['ADMIN', 'GERENTE', 'ACS', 'VISITANTE'].includes(roleNorm)) {
          router.replace('/dashboard');
          return;
        }

        await supabase.auth.signOut();
        setError('Perfil de acesso inativo ou não encontrado no banco de dados. Contate o Administrador.');
        setLoading(false);
        return;
      } catch {
        await supabase.auth.signOut().catch(() => {});
        setError('Não foi possível validar o acesso no Supabase. Verifique sua conexão e tente novamente.');
        setLoading(false);
        return;
      }
    }

    // 2. Fallback para credenciais de desenvolvimento apenas quando o Supabase não está configurado
    const devResult = await loginWithDevCredentials(cleanEmail, cleanPassword);
    if (devResult.success) {
      router.replace('/dashboard');
      return;
    }

    setError('Configure a conexão com o Supabase no ambiente do sistema.');
    setLoading(false);
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-50 via-zinc-50 to-zinc-100 dark:from-zinc-950 dark:via-zinc-900 dark:to-zinc-950 p-4 font-sans">
      {/* Alternador de Tema no Canto Superior Direito */}
      <div className="fixed top-4 right-4 z-40">
        <ThemeToggle showLabel />
      </div>

      <div className="w-full max-w-md space-y-8 rounded-2xl bg-white/95 p-8 shadow-xl backdrop-blur-md border border-zinc-200/80 dark:bg-zinc-900/90 dark:border-zinc-800">
        
        {/* Cabeçalho de Identidade e Parceria */}
        <div className="text-center space-y-4">
          <div className="space-y-1">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
              Desenvolvido em Parceria Institucional
            </span>
            <div className="grid grid-cols-4 items-center gap-1.5 rounded-2xl bg-white p-2.5 border border-zinc-200 shadow-sm dark:bg-white/95 dark:border-zinc-700">
              <div className="flex h-12 items-center justify-center p-0.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-prefeitura-pirai.png"
                  alt="Prefeitura de Piraí"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="flex h-12 items-center justify-center p-0.5 border-l border-zinc-200 dark:border-zinc-300">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-sus.jpg"
                  alt="SUS - Sistema Único de Saúde"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="flex h-12 items-center justify-center p-0.5 border-l border-zinc-200 dark:border-zinc-300">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-pet-saude.jpg"
                  alt="PET-Saúde Informação e Saúde Digital"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="flex h-12 items-center justify-center p-0.5 border-l border-zinc-200 dark:border-zinc-300">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-ugb-ferp.jpg"
                  alt="UGB FERP - Centro Universitário Geraldo Di Biase"
                  className="max-h-full max-w-full object-contain rounded-md"
                />
              </div>
            </div>
          </div>

          <div>
            <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">
              Saúde Digital Busca Ativa
            </h1>
            <p className="mt-1 text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
              Piraí • SUS • PET-Saúde • UGB FERP
            </p>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Plataforma de Gestão, Acompanhamento de DCNT e Busca Ativa (e-SUS APS)
          </p>
        </div>

        {/* Alerta de Erro */}
        {error && (
          <div className="flex items-center gap-3 rounded-xl bg-red-50 p-4 text-xs font-medium text-red-800 border border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900/60 animate-in fade-in duration-200">
            <AlertCircle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Formulário de Login */}
        <form onSubmit={handleLogin} className="space-y-5">
          <div className="space-y-1">
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              E-mail
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-zinc-400">
                <Mail className="h-4 w-4" />
              </div>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="block w-full rounded-xl border border-zinc-300 bg-white pl-10 pr-3 py-2.5 text-sm text-zinc-900 shadow-xs focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:border-blue-500"
                placeholder="operador@saude.gov.br"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              Senha
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-zinc-400">
                <Lock className="h-4 w-4" />
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="block w-full rounded-xl border border-zinc-300 bg-white pl-10 pr-3 py-2.5 text-sm text-zinc-900 shadow-xs focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:border-blue-500"
                placeholder="••••••••"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/20 transition-all hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Autenticando...</span>
              </div>
            ) : (
              "Entrar no Sistema"
            )}
          </button>
        </form>

        {/* Acesso Visitante (Somente Leitura) e QR Code */}
        <div className="mt-6 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                setError(null);
                setLoading(true);
                const res = await loginAsVisitor();
                if (res.success) {
                  router.replace("/dashboard");
                } else {
                  setError(res.error || "Não foi possível iniciar o modo visitante.");
                  setLoading(false);
                }
              }}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70 cursor-pointer disabled:opacity-50"
            >
              <Eye className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Entrar como Visitante</span>
            </button>

            <button
              type="button"
              onClick={() => setIsQrModalOpen(true)}
              title="Gerar QR Code com login automático na conta Visitante"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-xs font-bold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
            >
              <QrCode className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>QR Code</span>
            </button>
          </div>
        </div>

      </div>

      <VisitorQrModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
      />
    </div>
  );
}
