"use client";
import { createContext, useContext, useEffect, useState, useRef } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { db, doc, getDoc, getDocs, collection, setReadOnlySessionMode } from '@/lib/store/documents';
import { buildUnitAliasMap, normalizeUnitId, resolveCanonicalUnitId } from '@/lib/store/units';

export type AppUserRole = 'ADMIN' | 'GERENTE' | 'ACS' | 'VISITANTE';

export interface ExtendedUserProfile {
  uid: string;
  name: string;
  email: string;
  role: AppUserRole;
  unitId?: string | null;
  unitName?: string | null;
  assignedMicroareaCodes?: string[];
  ativo?: boolean;
  isDemoVisitor?: boolean;
}

type AuthState = {
  user: User | null;
  userProfile: ExtendedUserProfile | null;
  loading: boolean;
  unauthorizedMessage: string | null;
};

type AuthContextType = AuthState & {
  role: AppUserRole;
  isVisitor: boolean;
  userUnitId: string | null;
  userUnitNome: string | null;
  logout: () => Promise<void>;
  switchUnitForAdmin: (id: string, name: string) => void;
  loginWithDevCredentials: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  loginAsVisitor: () => Promise<{ success: boolean; error?: string }>;
};

const VISITOR_DEMO_STORAGE_KEY = 'visitor_demo_session';

const DEMO_VISITOR_PROFILE: ExtendedUserProfile = {
  uid: 'visitante-demo-id',
  name: 'Visitante (Somente Leitura)',
  email: 'visitante@dcntsaude.gov.br',
  role: 'VISITANTE',
  unitId: 'USF-003',
  unitName: 'USF Arrozal 3',
  ativo: true,
  isDemoVisitor: true,
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    userProfile: null,
    loading: true,
    unauthorizedMessage: null,
  });
  const generation = useRef(0);

  useEffect(() => {
    let alive = true;
    let lastLoadedUid: string | null | undefined = undefined;
    let inFlightUid: string | null | undefined = undefined;

    async function load(user: User | null) {
      const targetUid = user?.id || null;
      if (targetUid && (inFlightUid === targetUid || lastLoadedUid === targetUid)) {
        return;
      }
      inFlightUid = targetUid;
      const version = ++generation.current;
      if (!user) {
        lastLoadedUid = null;
        inFlightUid = undefined;
        if (alive) {
          if (typeof window !== 'undefined') {
            const visitorDemo = sessionStorage.getItem(VISITOR_DEMO_STORAGE_KEY);
            if (visitorDemo) {
              try {
                const parsed = JSON.parse(visitorDemo) as ExtendedUserProfile;
                if (parsed && parsed.uid && parsed.role === 'VISITANTE' && parsed.ativo) {
                  setReadOnlySessionMode(true);
                  setState({
                    user: { id: parsed.uid, email: parsed.email, user_metadata: { nome: parsed.name } } as unknown as User,
                    userProfile: parsed,
                    loading: false,
                    unauthorizedMessage: null,
                  });
                  return;
                }
              } catch {
                sessionStorage.removeItem(VISITOR_DEMO_STORAGE_KEY);
              }
            }

            if (isSupabaseConfigured) {
              localStorage.removeItem('dev_auth_logged');
            } else {
              const devLogged = localStorage.getItem('dev_auth_logged');
              if (devLogged) {
                try {
                  const parsed = JSON.parse(devLogged) as ExtendedUserProfile;
                  if (parsed && parsed.uid && parsed.ativo) {
                    setReadOnlySessionMode(parsed.role === 'VISITANTE');
                    setState({
                      user: { id: parsed.uid, email: parsed.email, user_metadata: { nome: parsed.name } } as unknown as User,
                      userProfile: parsed,
                      loading: false,
                      unauthorizedMessage: null,
                    });
                    return;
                  }
                } catch {
                  localStorage.removeItem('dev_auth_logged');
                }
              }
            }
          }
          setReadOnlySessionMode(false);
          setState({ user: null, userProfile: null, loading: false, unauthorizedMessage: null });
        }
        return;
      }

      if (typeof window !== 'undefined') {
        localStorage.removeItem('dev_auth_logged');
        sessionStorage.removeItem(VISITOR_DEMO_STORAGE_KEY);
      }

      try {
        let p: Record<string, any> | null = null;

        // 1. Leitura direta rápida do perfil por chave primária (evita escrita/trigger desnecessária no banco a cada login)
        try {
          const profile = await getDoc(doc(db, 'usuarios', user.id));
          if (profile.exists()) p = profile.data();
        } catch {
          // Seguir para fallback
        }

        // 2. Caso o documento ainda não esteja reconciliado pelo UID ou sem unidadeId (para GERENTE/ACS/VISITANTE), acionar resolve_my_profile
        const rolePreview = String(p?.perfil || '').trim().toUpperCase();
        const needsUnitResolution = (rolePreview === 'GERENTE' || rolePreview === 'ACS' || rolePreview === 'VISITANTE') && !p?.unidadeId && !p?.unidade_id;
        if (!p || !p.perfil || needsUnitResolution) {
          try {
            const { data: resolved } = await supabase.rpc('resolve_my_profile');
            if (resolved && typeof resolved === 'object' && !Array.isArray(resolved) && (resolved as any).perfil) {
              p = resolved as Record<string, any>;
            }
          } catch {
            // Ignorar erro de RPC e seguir para leitura da coleção
          }
        }

        if (!p || !p.perfil) {
          const userDocs = await getDocs(collection(db, 'usuarios'));
          const emailLower = (user.email || '').trim().toLowerCase();
          const matchedDoc = userDocs.docs.find((d) => {
            const dData = d.data();
            return (
              d.id === user.id ||
              dData.uid === user.id ||
              dData.authUid === user.id ||
              (emailLower && String(dData.email || '').trim().toLowerCase() === emailLower)
            );
          });
          if (matchedDoc) p = matchedDoc.data();
        }

        const roleNorm = String(p?.perfil || '').trim().toUpperCase();
        if (!p || !roleNorm || p.ativo === false || !['ADMIN', 'GERENTE', 'ACS', 'VISITANTE'].includes(roleNorm)) {
          throw new Error('Seu acesso está inativo ou sem perfil. Contate o administrador.');
        }
        p.perfil = roleNorm;

        const rawUnitId = String(p.unidadeId || p.unidade_id || '').trim();
        const normalizedUnitId = normalizeUnitId(rawUnitId);
        const effectiveUnitId = p.perfil === 'ADMIN' ? (rawUnitId ? normalizedUnitId : 'USF-003') : normalizedUnitId;

        const [allUnitsSnap, areasSnap] = await Promise.all([
          getDocs(collection(db, 'unidades')).catch(() => null),
          p.perfil === 'ACS' ? getDocs(collection(db, 'microareas')).catch(() => null) : Promise.resolve(null),
        ]);

        const unitEntries: Array<{ id?: string; codigo?: string; nome?: string; nomeNormalizado?: string }> = [];
        let matchedUnitName: string | null = null;
        if (allUnitsSnap) {
          allUnitsSnap.forEach((uDoc) => {
            const uData = uDoc.data();
            unitEntries.push({
              id: uDoc.id,
              codigo: uData.codigo,
              nome: uData.nome,
              nomeNormalizado: uData.nomeNormalizado,
            });
          });
          const aliasMap = buildUnitAliasMap(unitEntries);
          const resolvedId = resolveCanonicalUnitId(effectiveUnitId, aliasMap);
          const matchedUnitDoc = allUnitsSnap.docs.find((uDoc) => {
            const uData = uDoc.data();
            const uCode = resolveCanonicalUnitId(uData.codigo || uDoc.id, aliasMap);
            return uCode.toLowerCase() === resolvedId.toLowerCase();
          });
          if (matchedUnitDoc?.data()?.nome) {
            matchedUnitName = String(matchedUnitDoc.data().nome);
          }
        }

        const unitAliasMap = buildUnitAliasMap(unitEntries);
        const canonicalUnitId = resolveCanonicalUnitId(effectiveUnitId, unitAliasMap);
        if (!matchedUnitName && canonicalUnitId) {
          const unit = await getDoc(doc(db, 'unidades', canonicalUnitId)).catch(() => null);
          if (unit?.exists() && unit.data().nome) {
            matchedUnitName = String(unit.data().nome);
          }
        }

        let assignedCodes: string[] = [];
        if (p.perfil === 'ACS' && areasSnap) {
          const acsIdentifiers = new Set(
            [user.id, p.uid, p.authUid]
              .map((v) => String(v || '').trim())
              .filter(Boolean)
          );
          const codeSet = new Set<string>();
          areasSnap.docs.forEach((a) => {
            const mData = a.data();
            if (mData.ativo === false) return;
            const mAcsId = String(mData.acsId || '').trim();
            if (mAcsId && acsIdentifiers.has(mAcsId) && mData.codigo) {
              codeSet.add(String(mData.codigo));
            }
          });
          if (codeSet.size === 0 && Array.isArray(p.microareaIds)) {
            areasSnap.docs.forEach((a) => {
              const mData = a.data();
              if (mData.ativo === false) return;
              if (p.microareaIds.includes(a.id) || (mData.codigo && p.microareaIds.includes(mData.codigo))) {
                if (mData.codigo) codeSet.add(String(mData.codigo));
              }
            });
          }
          assignedCodes = Array.from(codeSet);
        }

        if (alive && version === generation.current) {
          lastLoadedUid = user.id;
          inFlightUid = undefined;
          setReadOnlySessionMode(p.perfil === 'VISITANTE');
          setState({
            user,
            loading: false,
            unauthorizedMessage: null,
            userProfile: {
              uid: user.id,
              name: p.nome,
              email: user.email || p.email || '',
              role: p.perfil,
              unitId: canonicalUnitId,
              unitName: matchedUnitName || (canonicalUnitId === 'USF-003' ? 'USF Arrozal 3' : canonicalUnitId),
              assignedMicroareaCodes: assignedCodes,
              ativo: true,
            },
          });
        }
      } catch (error) {
        if (alive && version === generation.current) {
          lastLoadedUid = null;
          inFlightUid = undefined;
          setState({
            user,
            userProfile: null,
            loading: false,
            unauthorizedMessage: error instanceof Error ? error.message : 'Não foi possível validar seu acesso.',
          });
        }
      }
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED' && lastLoadedUid === (session?.user?.id || null)) {
        return;
      }
      setTimeout(() => { if (alive) void load(session?.user || null); }, 0);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (alive) void load(error ? null : data.session?.user || null);
    });

    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);

  const loginWithDevCredentials = async (emailInput: string, passwordInput: string): Promise<{ success: boolean; error?: string }> => {
    if (isSupabaseConfigured) {
      return { success: false, error: 'Use uma conta autenticada no Supabase Auth.' };
    }
    const cleanEmail = (emailInput || '').trim().toLowerCase();
    const cleanPassword = (passwordInput || '').trim();

    let devProfile: ExtendedUserProfile | null = null;

    if (cleanEmail === 'admin@dcntsaude.gov.br' && cleanPassword === 'Admin@123456') {
      devProfile = {
        uid: 'admin-dev-id',
        name: 'Administrador Sistema',
        email: 'admin@dcntsaude.gov.br',
        role: 'ADMIN',
        unitId: 'USF-003',
        unitName: 'USF Arrozal 3',
        ativo: true,
      };
    } else if (
      (cleanEmail === 'gerente@dcntsaude.gov.br' || cleanEmail === 'gerente.arrozal3@usf.gov.br') &&
      (cleanPassword === 'Admin@123456' || cleanPassword === 'GerentePass123!')
    ) {
      devProfile = {
        uid: 'gerente-arrozal-3',
        name: 'Gerente USF Arrozal 3',
        email: cleanEmail,
        role: 'GERENTE',
        unitId: 'USF-003',
        unitName: 'USF Arrozal 3',
        ativo: true,
      };
    } else if (
      (cleanEmail === 'acs@dcntsaude.gov.br' || cleanEmail === 'ana.souza@usf.gov.br') &&
      (cleanPassword === 'Admin@123456' || cleanPassword === 'AcsPass123!')
    ) {
      devProfile = {
        uid: 'acs-ana-souza',
        name: 'Ana Maria Souza (ACS)',
        email: cleanEmail,
        role: 'ACS',
        unitId: 'USF-003',
        unitName: 'USF Arrozal 3',
        assignedMicroareaCodes: ['56', '01'],
        ativo: true,
      };
    } else if (
      cleanEmail === 'visitante@dcntsaude.gov.br' &&
      (cleanPassword === 'Admin@123456' || cleanPassword === 'Visitante123!')
    ) {
      devProfile = { ...DEMO_VISITOR_PROFILE };
    }

    if (devProfile) {
      setReadOnlySessionMode(devProfile.role === 'VISITANTE');
      if (typeof window !== 'undefined') {
        localStorage.setItem('dev_auth_logged', JSON.stringify(devProfile));
      }
      generation.current++;
      setState({
        user: { id: devProfile.uid, email: devProfile.email, user_metadata: { nome: devProfile.name } } as unknown as User,
        userProfile: devProfile,
        loading: false,
        unauthorizedMessage: null,
      });
      return { success: true };
    }

    return { success: false, error: 'Credenciais inválidas.' };
  };

  const loginAsVisitor = async (): Promise<{ success: boolean; error?: string }> => {
    // 1. Tenta autenticar conta VISITANTE real no Supabase (quando provisionada pela migração SQL)
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: 'visitante@dcntsaude.gov.br',
          password: 'Admin@123456',
        });
        if (!error && data.user) {
          const profileSnap = await getDoc(doc(db, 'usuarios', data.user.id)).catch(() => null);
          const perfil = String(profileSnap?.data()?.perfil || '').trim().toUpperCase();
          if (perfil === 'VISITANTE' && profileSnap?.data()?.ativo !== false) {
            setReadOnlySessionMode(true);
            return { success: true };
          }
          await supabase.auth.signOut().catch(() => {});
        }
      } catch {
        // Seguir para modo visitante demonstrativo local
      }
    }

    // 2. Modo Visitante Demonstrativo local (100% somente leitura, sem persistência no banco)
    setReadOnlySessionMode(true);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(VISITOR_DEMO_STORAGE_KEY, JSON.stringify(DEMO_VISITOR_PROFILE));
      localStorage.removeItem('dev_auth_logged');
    }
    generation.current++;
    setState({
      user: {
        id: DEMO_VISITOR_PROFILE.uid,
        email: DEMO_VISITOR_PROFILE.email,
        user_metadata: { nome: DEMO_VISITOR_PROFILE.name },
      } as unknown as User,
      userProfile: DEMO_VISITOR_PROFILE,
      loading: false,
      unauthorizedMessage: null,
    });
    return { success: true };
  };

  const logout = async () => {
    setReadOnlySessionMode(false);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('dev_auth_logged');
      sessionStorage.removeItem(VISITOR_DEMO_STORAGE_KEY);
    }
    await supabase.auth.signOut().catch(() => {});
    generation.current++;
    setState({ user: null, userProfile: null, loading: false, unauthorizedMessage: null });
  };

  const switchUnitForAdmin = (unitId: string, unitName: string) =>
    setState(s => (s.userProfile?.role === 'ADMIN' ? { ...s, userProfile: { ...s.userProfile, unitId, unitName } } : s));

  const currentRole: AppUserRole = state.userProfile?.role || 'ACS';

  return (
    <AuthContext.Provider
      value={{
        ...state,
        role: currentRole,
        isVisitor: currentRole === 'VISITANTE',
        userUnitId: state.userProfile?.unitId || null,
        userUnitNome: state.userProfile?.unitName || null,
        logout,
        switchUnitForAdmin,
        loginWithDevCredentials,
        loginAsVisitor,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider ausente');
  return value;
}
