"use client";

import React, { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/app-layout";
import { DcntParameters } from "@/types/dcnt";
import {
  DEFAULT_DCNT_PARAMETERS,
  getDcntParametersFromStore,
  saveDcntParametersInStore,
} from "@/lib/store/parameters";
import {
  getAllActiveUnitsFromStore,
  createHealthUnit,
  ensureUnitMicroareaInStore,
  getMicroareasByUnit,
  assignAcsToMicroarea,
  getAcsUsersByUnit,
  getAllUserProfilesFromStore,
  migrateExistingPatientsMicroareaLinks,
  getUnitAdministrativeDiagnostics,
  getPatientCountMapByMicroarea,
  createAcsUser,
  recordAuditLog,
  HealthUnit,
  MicroareaDoc,
  UserProfileDoc,
  normalizeUnitId,
} from "@/lib/store/units";
import { useAuth } from "@/context/auth-context";
import { useRouter } from "next/navigation";
import { db } from "@/lib/store/documents";
import { supabase } from "@/lib/supabase";
import { doc, updateDoc, serverTimestamp } from "@/lib/store/documents";
import { getImportHistoryFromStore } from "@/lib/store/imports";
import { purgeAdminDataInStore, AdminPurgeTarget } from "@/lib/store/admin-maintenance";
import {
  Settings,
  Users,
  Building2,
  UserCheck,
  Sliders,
  FileSpreadsheet,
  ShieldAlert,
  Save,
  Plus,
  Edit2,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Info,
  MapPin,
  ShieldCheck,
  UserPlus,
  Layers,
  Lock,
  Tag,
  KeyRound,
  Mail,
  Check,
  XCircle,
  Phone,
  ArrowRightLeft,
  Trash2,
  Database,
} from "lucide-react";

interface ReconciledUser extends UserProfileDoc {
  docId?: string;
  authStatus?: "AUTH_OK" | "AUTH_UID_DIVERGENTE" | "AUTH_INEXISTENTE";
  authUid?: string | null;
}

export default function ConfiguracoesPage() {
  const router = useRouter();
  const { role, isVisitor, userUnitId, userUnitNome, userProfile } = useAuth();

  const [activeTab, setActiveTab] = useState<"unidades" | "microareas" | "acs" | "usuarios" | "cargas" | "diagnostico" | "parametros" | "manutencao">("microareas");
  const [params, setParams] = useState<DcntParameters>(DEFAULT_DCNT_PARAMETERS);
  const [isSavingParams, setIsSavingParams] = useState(false);
  const [paramsSavedMessage, setParamsSavedMessage] = useState<string | null>(null);
  const [newMicroareaCode, setNewMicroareaCode] = useState("");
  const [isCreatingMicroarea, setIsCreatingMicroarea] = useState(false);

  // Unidades de Saúde / Áreas
  const [units, setUnits] = useState<HealthUnit[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState<string>("");
  const [loadingUnits, setLoadingUnits] = useState(true);

  // Microáreas
  const [microareas, setMicroareas] = useState<MicroareaDoc[]>([]);
  const [patientCounts, setPatientCounts] = useState<Record<string, number>>({});
  const [loadingMicroareas, setLoadingMicroareas] = useState(false);

  // Profissionais ACS
  const [acsUsers, setAcsUsers] = useState<ReconciledUser[]>([]);
  const [loadingAcs, setLoadingAcs] = useState(false);

  // Usuários Globais (Visão ADMIN)
  const [allUsers, setAllUsers] = useState<ReconciledUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Controle de Cargas
  const [cargasHistory, setCargasHistory] = useState<any[]>([]);
  const [loadingCargas, setLoadingCargas] = useState(false);

  // Diagnóstico Administrativo
  const [unitDiag, setUnitDiag] = useState<any>(null);
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationResult, setMigrationResult] = useState<string | null>(null);

  // Modais de Criação
  const [showNewUnitModal, setShowNewUnitModal] = useState(false);
  const [newUnitForm, setNewUnitForm] = useState({
    nome: "",
    codigo: "",
    municipio: "Piraí",
    cnes: "",
    tipo: "USF",
    responsavelNome: "",
    responsavelCargo: "Gerente da Unidade",
    criarGerenteImediato: true,
    gerenteEmail: "",
    gerenteSenha: "Admin@123456",
  });

  // Modal Novo ACS
  const [showNewAcsModal, setShowNewAcsModal] = useState(false);
  const [newAcsForm, setNewAcsForm] = useState({
    nome: "",
    email: "",
    telefone: "",
    unidadeId: "",
    senhaInicial: "Admin@123456",
    criarAuthImediato: true,
    microareaIds: [] as string[],
  });
  const [quickAcsMaInput, setQuickAcsMaInput] = useState("");
  const [isCreatingAcs, setIsCreatingAcs] = useState(false);

  // Microárea rápida sob demanda no modal de associação de ACS
  const [quickMicroareaCode, setQuickMicroareaCode] = useState("");
  const [isAddingQuickMa, setIsAddingQuickMa] = useState(false);

  // Modal Novo Usuário (Servidor API Admin)
  const [showNewUserModal, setShowNewUserModal] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    nome: "",
    email: "",
    senhaInicial: "",
    confirmarSenha: "",
    perfil: "GERENTE" as "ADMIN" | "GERENTE" | "ACS" | "VISITANTE",
    unidadeId: "",
  });
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [userCreationError, setUserCreationError] = useState<string | null>(null);
  const [userCreationSuccess, setUserCreationSuccess] = useState<string | null>(null);

  // Modal Criar Acesso
  const [createAccessTarget, setCreateAccessTarget] = useState<ReconciledUser | null>(null);
  const [createAccessForm, setCreateAccessForm] = useState({ senhaInicial: "", confirmarSenha: "" });
  const [isCreatingAccess, setIsCreatingAccess] = useState(false);
  const [createAccessError, setCreateAccessError] = useState<string | null>(null);
  const [createAccessSuccess, setCreateAccessSuccess] = useState<string | null>(null);

  // Modal Redefinir Senha Temporária Direta
  const [resetPassTarget, setResetPassTarget] = useState<ReconciledUser | null>(null);
  const [resetPassForm, setResetPassForm] = useState({ novaSenha: "", confirmarSenha: "" });
  const [isResettingPass, setIsResettingPass] = useState(false);
  const [resetPassError, setResetPassError] = useState<string | null>(null);
  const [resetPassSuccess, setResetPassSuccess] = useState<string | null>(null);

  // Modal de Vínculo de Microáreas ao ACS
  const [assignAcsTarget, setAssignAcsTarget] = useState<ReconciledUser | null>(null);
  const [selectedMicroareaIdsForAcs, setSelectedMicroareaIdsForAcs] = useState<string[]>([]);
  const [transferConflictPrompt, setTransferConflictPrompt] = useState<{
    microareaId: string;
    microareaNome: string;
    existingAcsNome: string;
  } | null>(null);

  const [editingMicroarea, setEditingMicroarea] = useState<MicroareaDoc | null>(null);
  const [selectedAcsForMicroarea, setSelectedAcsForMicroarea] = useState<string>("");

  // Limpeza de Dados (Exclusivo ADMIN)
  const [purgeModalTarget, setPurgeModalTarget] = useState<AdminPurgeTarget | null>(null);
  const [purgeConfirmText, setPurgeConfirmText] = useState("");
  const [isPurgingData, setIsPurgingData] = useState(false);
  const [purgeError, setPurgeError] = useState<string | null>(null);
  const [purgeFeedback, setPurgeFeedback] = useState<string | null>(null);

  const openPurgeModal = (target: AdminPurgeTarget) => {
    if ((role as string) !== "ADMIN") return;
    setPurgeModalTarget(target);
    setPurgeConfirmText("");
    setPurgeError(null);
  };

  const handleConfirmPurge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purgeModalTarget || (role as string) !== "ADMIN") return;

    const expectedPhrase = purgeModalTarget === "patients" ? "APAGAR PACIENTES" : "APAGAR CARGAS";
    if (purgeConfirmText.trim().toUpperCase() !== expectedPhrase) {
      setPurgeError(`Digite exatamente "${expectedPhrase}" para confirmar a exclusão.`);
      return;
    }

    setIsPurgingData(true);
    setPurgeError(null);
    setPurgeFeedback(null);

    try {
      const result = await purgeAdminDataInStore(purgeModalTarget);
      const successText =
        purgeModalTarget === "patients"
          ? `Todos os pacientes foram excluídos com sucesso (${result.deletedCount} registro(s) principal(is) removido(s)).`
          : `Todo o histórico de cargas foi excluído com sucesso (${result.deletedCount} carga(s) removida(s)).`;

      setPurgeFeedback(successText);
      setPurgeModalTarget(null);
      setPurgeConfirmText("");

      await Promise.all([
        fetchCargas(),
        selectedUnitId ? fetchUnitData(selectedUnitId) : Promise.resolve(),
      ]);
    } catch (err: unknown) {
      setPurgeError(err instanceof Error ? err.message : "Não foi possível concluir a limpeza dos dados.");
    } finally {
      setIsPurgingData(false);
    }
  };

  // Carregar Unidades
  const fetchUnits = async () => {
    setLoadingUnits(true);
    try {
      const list = await getAllActiveUnitsFromStore();
      setUnits(list);

      const targetUnitId = ((role as string) === "GERENTE" || isVisitor) && userUnitId ? normalizeUnitId(userUnitId) : (list.length > 0 ? list[0].id : "");
      setSelectedUnitId(targetUnitId);
    } catch (err) {
      // Ignorar
    } finally {
      setLoadingUnits(false);
    }
  };

  // Consultar usuários reconciliados com suporte direto a RPC gerenciado
  const fetchAllUsers = async () => {
    setLoadingUsers(true);
    try {
      // 1. Tentar RPC list_managed_users no Supabase (funciona para GERENTE e ADMIN sem precisar de service_role)
      const { data: rpcUsers, error: rpcErr } = await supabase.rpc("list_managed_users");
      if (!rpcErr && Array.isArray(rpcUsers) && rpcUsers.length > 0) {
        setAllUsers(
          rpcUsers.map((u: any) => {
            const rawUnit = u.unidadeId || u.unidade_id;
            return {
              uid: u.uid || u.authUid || u.auth_uid,
              docId: u.docId || u.uid,
              nome: u.nome || "Usuário",
              email: u.email,
              perfil: u.perfil,
              unidadeId: rawUnit ? normalizeUnitId(rawUnit) : undefined,
              microareaIds: u.microareaIds || u.microarea_ids || [],
              authStatus: u.authStatus || u.auth_status || (u.authUid || u.auth_uid ? "AUTH_OK" : "AUTH_INEXISTENTE"),
              authUid: u.authUid || u.auth_uid || u.uid,
              authAtiva: u.ativo !== false,
              ativo: u.ativo !== false,
            };
          })
        );
        return;
      }

      // 2. Fallback para API do Next.js
      const idToken = (await supabase.auth.getSession()).data.session?.access_token || "";
      const res = await fetch("/api/admin/users/list-with-auth", {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAllUsers(data.users || []);
      }
    } catch (err) {
      // Ignorar
    } finally {
      setLoadingUsers(false);
    }
  };

  // Carregar dados de Microáreas, ACS e Contagem de Pacientes para a unidade selecionada
  const fetchUnitData = async (uId: string) => {
    if (!uId) return;
    setLoadingMicroareas(true);
    setLoadingAcs(true);
    try {
      const [maList, rawAcsList, diag] = await Promise.all([
        getMicroareasByUnit(uId),
        getAcsUsersByUnit(uId),
        getUnitAdministrativeDiagnostics(uId),
      ]);
      setMicroareas(maList);

      // Associar status de autenticação real aos ACS da unidade
      const reconcAcsList: ReconciledUser[] = rawAcsList.map((a) => {
        const matched = allUsers.find((u) => u.email === a.email);
        return {
          ...a,
          authStatus: matched?.authStatus || "AUTH_INEXISTENTE",
          authUid: matched?.authUid || a.uid,
          docId: a.uid,
        };
      });
      setAcsUsers(reconcAcsList);

      setPatientCounts(diag?.patientCountMap || {});
      setUnitDiag(diag);
    } catch (err) {
      // Ignorar
    } finally {
      setLoadingMicroareas(false);
      setLoadingAcs(false);
    }
  };

  // Carregar Histórico do Controle de Cargas
  const fetchCargas = async () => {
    setLoadingCargas(true);
    try {

      const storeHistory = await getImportHistoryFromStore();
      setCargasHistory(
        storeHistory.map((item) => ({
          id_carga: item.id || Math.random().toString(),
          data_carga: item.uploadedAt?.substring(0, 10) || new Date().toISOString().substring(0, 10),
          hora_carga: item.uploadedAt?.substring(11, 16) || "00:00",
          data_hora: item.uploadedAt || new Date().toISOString(),
          responsavel_carga: item.uploadedBy || "Responsável Carga",
          responsavel_perfil: "GERENTE",
          area_nome: item.unidadeNome || "USF Arrozal 3",
          arquivo_nome: item.fileName || "relatorio-esus.csv",
          total_registros: item.totalRows || 0,
          novos_pacientes: item.newPatients || 0,
          pacientes_atualizados: item.updatedPatients || 0,
          novos_atendimentos: (item as any).novosAtendimentos || 0,
          novos_pesos: item.weightCount || (item as any).novosPesos || 0,
          status: item.status || "Concluído",
        }))
      );
    } catch (e) {
      console.warn("Aviso ao buscar controle de cargas:", e);
    } finally {
      setLoadingCargas(false);
    }
  };

  const [isCreatingUnit, setIsCreatingUnit] = useState(false);

  // Criar Nova Área / Unidade de Saúde (ADMIN) com opção de criar Gerente
  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUnitForm.nome || !newUnitForm.codigo) {
      alert("Nome e Código da Área são obrigatórios.");
      return;
    }
    const cleanCodigo = normalizeUnitId(newUnitForm.codigo);
    setIsCreatingUnit(true);
    try {
      const cleanGerenteEmail =
        newUnitForm.criarGerenteImediato && newUnitForm.gerenteEmail
          ? newUnitForm.gerenteEmail.trim().toLowerCase()
          : undefined;

      // 1. Criar unidade de saúde no banco
      await createHealthUnit({
        nome: newUnitForm.nome.trim(),
        codigo: cleanCodigo,
        municipio: newUnitForm.municipio?.trim() || "Piraí",
        cnes: newUnitForm.cnes?.trim() || undefined,
        tipo: newUnitForm.tipo,
        responsavelNome: newUnitForm.responsavelNome?.trim() || undefined,
        responsavelCargo: newUnitForm.responsavelCargo?.trim() || "Gerente da Unidade",
        gerenteNome: newUnitForm.responsavelNome?.trim() || undefined,
        gerenteEmail: cleanGerenteEmail,
        ativo: true,
      });

      // 2. Se optou por criar a conta de login do Gerente responsável imediatamente
      if (newUnitForm.criarGerenteImediato && cleanGerenteEmail) {
        if (!newUnitForm.gerenteSenha || newUnitForm.gerenteSenha.length < 8) {
          alert("Aviso: A unidade foi criada, mas a senha do Gerente deve possuir no mínimo 8 caracteres.");
        } else {
          try {
            const { data: rpcData, error: rpcErr } = await supabase.rpc("upsert_managed_user_account", {
              p_email: cleanGerenteEmail,
              p_password: newUnitForm.gerenteSenha,
              p_nome: newUnitForm.responsavelNome?.trim() || `Gerente ${newUnitForm.nome.trim()}`,
              p_perfil: "GERENTE",
              p_unidade_id: cleanCodigo,
            });
            if (rpcErr || !rpcData?.uid) {
              throw rpcErr || new Error("RPC upsert_managed_user_account não retornou UID.");
            }
          } catch {
            // Fallback para rota de API
            const idToken = (await supabase.auth.getSession()).data.session?.access_token || "";
            await fetch("/api/admin/users", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                nome: newUnitForm.responsavelNome?.trim() || `Gerente ${newUnitForm.nome.trim()}`,
                email: cleanGerenteEmail,
                senhaInicial: newUnitForm.gerenteSenha,
                perfil: "GERENTE",
                unidadeId: cleanCodigo,
                ativo: true,
              }),
            }).catch(() => { });
          }
        }
      }

      await fetchUnits();
      await fetchAllUsers();
      setShowNewUnitModal(false);
      setNewUnitForm({
        nome: "",
        codigo: "",
        municipio: "Piraí",
        cnes: "",
        tipo: "USF",
        responsavelNome: "",
        responsavelCargo: "Gerente da Unidade",
        criarGerenteImediato: true,
        gerenteEmail: "",
        gerenteSenha: "Admin@123456",
      });
      alert(`Unidade de Saúde ${newUnitForm.nome.trim()} (${cleanCodigo}) cadastrada com sucesso!`);
    } catch (err: any) {
      alert(`Erro ao cadastrar área: ${err.message}`);
    } finally {
      setIsCreatingUnit(false);
    }
  };

  const fetchParameters = async () => {
    try {
      const loaded = await getDcntParametersFromStore();
      setParams(loaded);
    } catch (err) {
      // Ignorar
    }
  };

  const handleSaveParameters = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVisitor) return;
    setIsSavingParams(true);
    setParamsSavedMessage(null);
    try {
      await saveDcntParametersInStore(params);
      setParamsSavedMessage("✓ Parâmetros clínicos e de Busca Ativa salvos com sucesso no Supabase!");
      setTimeout(() => setParamsSavedMessage(null), 4000);
    } catch (err: any) {
      alert(`Erro ao salvar parâmetros: ${err.message}`);
    } finally {
      setIsSavingParams(false);
    }
  };

  const handleCreateMicroarea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVisitor) return;
    if (!newMicroareaCode.trim() || !selectedUnitId) return;
    setIsCreatingMicroarea(true);
    try {
      await ensureUnitMicroareaInStore(selectedUnitId, newMicroareaCode.trim());
      setNewMicroareaCode("");
      await fetchUnitData(selectedUnitId);
    } catch (err: any) {
      alert(`Erro ao cadastrar microárea: ${err.message}`);
    } finally {
      setIsCreatingMicroarea(false);
    }
  };

  useEffect(() => {
    if (!userProfile) return;
    fetchUnits();
    fetchAllUsers();
    fetchCargas();
    fetchParameters();
  }, [userProfile?.uid]);

  useEffect(() => {
    if (selectedUnitId) {
      fetchUnitData(selectedUnitId);
    }
  }, [selectedUnitId]);

  useEffect(() => {
    if (allUsers.length === 0) return;
    setAcsUsers((prev) =>
      prev.map((a) => {
        const matched = allUsers.find((u) => u.email === a.email);
        return {
          ...a,
          authStatus: matched?.authStatus || a.authStatus || "AUTH_INEXISTENTE",
          authUid: matched?.authUid || a.authUid || a.uid,
        };
      })
    );
  }, [allUsers]);

  // Criar Novo ACS na Unidade (com Login imediato e Atribuição de Microáreas na mesma tela)
  const handleCreateAcs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAcsForm.nome || !newAcsForm.email) {
      alert("Nome e E-mail são obrigatórios.");
      return;
    }

    const cleanEmail = newAcsForm.email.trim().toLowerCase();
    const activeUnit = normalizeUnitId((role as string) === "GERENTE" ? (userUnitId || selectedUnitId) : (newAcsForm.unidadeId || selectedUnitId));

    if (!activeUnit) {
      alert("Por favor, selecione uma Unidade de Saúde.");
      return;
    }

    setIsCreatingAcs(true);

    try {
      let createdUid = "";
      const selectedMAs = [...newAcsForm.microareaIds];

      if (newAcsForm.criarAuthImediato) {
        if (!newAcsForm.senhaInicial || newAcsForm.senhaInicial.length < 8) {
          alert("A senha inicial deve possuir no mínimo 8 caracteres.");
          setIsCreatingAcs(false);
          return;
        }

        try {
          const { data: rpcData, error: rpcErr } = await supabase.rpc("upsert_managed_user_account", {
            p_email: cleanEmail,
            p_password: newAcsForm.senhaInicial,
            p_nome: newAcsForm.nome.trim(),
            p_perfil: "ACS",
            p_unidade_id: activeUnit,
            p_telefone: newAcsForm.telefone || null,
          });
          if (!rpcErr && rpcData?.uid) {
            createdUid = rpcData.uid;
          } else {
            throw rpcErr || new Error("RPC upsert_managed_user_account não retornou UID.");
          }
        } catch {
          // Fallback para rota de API
          const idToken = (await supabase.auth.getSession()).data.session?.access_token || "";
          const res = await fetch("/api/admin/users", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              nome: newAcsForm.nome.trim(),
              email: cleanEmail,
              senhaInicial: newAcsForm.senhaInicial,
              perfil: "ACS",
              unidadeId: activeUnit,
              ativo: true,
            }),
          });

          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Erro ao criar conta de ACS.");
          createdUid = data.uid || data.user?.id || "";
        }
      } else {
        createdUid = await createAcsUser({
          nome: newAcsForm.nome.trim(),
          email: cleanEmail,
          telefone: newAcsForm.telefone,
          unidadeId: activeUnit,
        });
      }

      // Atribuir as microáreas selecionadas ao ACS criado
      if (selectedMAs.length > 0) {
        for (const maId of selectedMAs) {
          try {
            await assignAcsToMicroarea(maId, createdUid, newAcsForm.nome.trim(), userProfile?.uid || "gerente");
          } catch {
            // Ignorar falha pontual
          }
        }
      }

      setShowNewAcsModal(false);
      setNewAcsForm({
        nome: "",
        email: "",
        telefone: "",
        unidadeId: "",
        senhaInicial: "Admin@123456",
        criarAuthImediato: true,
        microareaIds: [],
      });
      setQuickAcsMaInput("");
      await fetchAllUsers();
      await fetchUnitData(activeUnit);
      alert(`ACS ${newAcsForm.nome.trim()} cadastrado com sucesso com ${selectedMAs.length} microárea(s) vinculada(s)!`);
    } catch (err: any) {
      alert(`Erro ao criar ACS: ${err.message}`);
    } finally {
      setIsCreatingAcs(false);
    }
  };

  // Cadastrar nova microárea sob demanda para o ACS alvo no modal de associação
  const handleQuickAddMicroareaToAcs = async () => {
    if (!assignAcsTarget || !quickMicroareaCode.trim()) return;
    const cleanCode = quickMicroareaCode.trim();
    setIsAddingQuickMa(true);
    try {
      const { microareaId } = await ensureUnitMicroareaInStore(selectedUnitId, cleanCode);
      const targetUid = assignAcsTarget.authUid || assignAcsTarget.uid;
      await assignAcsToMicroarea(microareaId, targetUid, assignAcsTarget.nome, userProfile?.uid || "gerente");
      setSelectedMicroareaIdsForAcs((prev) => (prev.includes(microareaId) ? prev : [...prev, microareaId]));
      setQuickMicroareaCode("");
      await fetchUnitData(selectedUnitId);
    } catch (err: any) {
      alert(`Erro ao adicionar e atribuir microárea: ${err.message}`);
    } finally {
      setIsAddingQuickMa(false);
    }
  };

  // Criar Novo Usuário (GERENTE / ADMIN / ACS)
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserCreationError(null);
    setUserCreationSuccess(null);

    if (!newUserForm.nome || !newUserForm.email) {
      setUserCreationError("Nome completo e E-mail são obrigatórios.");
      return;
    }

    if (!newUserForm.senhaInicial || newUserForm.senhaInicial.length < 8) {
      setUserCreationError("A senha inicial deve possuir no mínimo 8 caracteres.");
      return;
    }

    if (newUserForm.senhaInicial !== newUserForm.confirmarSenha) {
      setUserCreationError("A confirmação da senha não confere.");
      return;
    }

    const targetUnit = newUserForm.unidadeId || selectedUnitId;
    if (newUserForm.perfil !== "ADMIN" && !targetUnit) {
      setUserCreationError("Por favor, selecione uma Unidade de Saúde.");
      return;
    }

    setIsCreatingUser(true);

    try {
      const idToken = (await supabase.auth.getSession()).data.session?.access_token || "";
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          nome: newUserForm.nome,
          email: newUserForm.email,
          senhaInicial: newUserForm.senhaInicial,
          perfil: newUserForm.perfil,
          unidadeId: newUserForm.perfil === "ADMIN" ? null : targetUnit,
          ativo: true,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao criar usuário.");

      setUserCreationSuccess(`Usuário ${newUserForm.perfil} (${newUserForm.email}) criado com sucesso!`);
      setNewUserForm({
        nome: "",
        email: "",
        senhaInicial: "",
        confirmarSenha: "",
        perfil: "GERENTE",
        unidadeId: "",
      });
      await fetchAllUsers();
      if (selectedUnitId) await fetchUnitData(selectedUnitId);

      setTimeout(() => {
        setShowNewUserModal(false);
        setUserCreationSuccess(null);
      }, 1500);
    } catch (err: any) {
      setUserCreationError(err.message || String(err));
    } finally {
      setIsCreatingUser(false);
    }
  };

  // Abrir Modal de Vínculo de Microáreas para o ACS
  const handleOpenAssignMicroareas = (acs: ReconciledUser) => {
    setAssignAcsTarget(acs);
    const assignedMAs = microareas
      .filter((m) => m.acsId && (m.acsId === acs.uid || m.acsId === acs.authUid || m.acsId === acs.docId))
      .map((m) => m.id);
    setSelectedMicroareaIdsForAcs(assignedMAs);
  };

  // Alternar checkbox de Microárea para o ACS
  const handleToggleMicroareaCheckbox = async (ma: MicroareaDoc) => {
    if (!assignAcsTarget) return;
    const targetAcsUid = assignAcsTarget.authUid || assignAcsTarget.uid;

    const isCurrentlyAssigned = selectedMicroareaIdsForAcs.includes(ma.id);

    if (isCurrentlyAssigned) {
      // Desvincular
      try {
        await assignAcsToMicroarea(ma.id, null, null, userProfile?.uid || "gerente");
        setSelectedMicroareaIdsForAcs((prev) => prev.filter((id) => id !== ma.id));
        await fetchUnitData(selectedUnitId);
      } catch (err: any) {
        alert(`Erro ao desvincular microárea: ${err.message}`);
      }
    } else {
      // Se a microárea já estiver atribuída a outro ACS, pedir confirmação de transferência
      if (
        ma.acsId &&
        ma.acsId !== targetAcsUid &&
        ma.acsId !== assignAcsTarget.uid &&
        ma.acsId !== assignAcsTarget.docId
      ) {
        const existingAcsObj = acsUsers.find(
          (a) => a.uid === ma.acsId || a.authUid === ma.acsId || a.docId === ma.acsId
        );
        setTransferConflictPrompt({
          microareaId: ma.id,
          microareaNome: ma.nome,
          existingAcsNome: ma.acsNome || existingAcsObj?.nome || "Outro ACS",
        });
        return;
      }

      // Atribuir diretamente
      try {
        await assignAcsToMicroarea(ma.id, targetAcsUid, assignAcsTarget.nome, userProfile?.uid || "gerente");
        setSelectedMicroareaIdsForAcs((prev) => [...prev, ma.id]);
        await fetchUnitData(selectedUnitId);
      } catch (err: any) {
        alert(`Erro ao vincular microárea: ${err.message}`);
      }
    }
  };

  // Confirmar Transferência de Responsabilidade
  const handleConfirmTransferMicroarea = async () => {
    if (!transferConflictPrompt || !assignAcsTarget) return;
    const targetAcsUid = assignAcsTarget.authUid || assignAcsTarget.uid;
    try {
      await assignAcsToMicroarea(
        transferConflictPrompt.microareaId,
        targetAcsUid,
        assignAcsTarget.nome,
        userProfile?.uid || "gerente"
      );
      setSelectedMicroareaIdsForAcs((prev) => [...prev, transferConflictPrompt.microareaId]);
      setTransferConflictPrompt(null);
      await fetchUnitData(selectedUnitId);
    } catch (err: any) {
      alert(`Erro na transferência de responsabilidade: ${err.message}`);
    }
  };

  // Atribuir/Trocar ACS diretamente da tabela de Microáreas
  const handleSaveMicroareaAcs = async () => {
    if (!editingMicroarea) return;
    try {
      const selectedAcsObj = acsUsers.find(
        (a) => a.uid === selectedAcsForMicroarea || a.authUid === selectedAcsForMicroarea
      );
      const targetAcsUid = selectedAcsObj ? selectedAcsObj.authUid || selectedAcsObj.uid : null;
      await assignAcsToMicroarea(
        editingMicroarea.id,
        targetAcsUid,
        selectedAcsObj?.nome || null,
        userProfile?.uid || "gerente"
      );
      setEditingMicroarea(null);
      await fetchUnitData(selectedUnitId);
    } catch (err: any) {
      alert(`Erro ao vincular ACS: ${err.message}`);
    }
  };

  // Ativar / Desativar Usuário
  const handleToggleUserStatus = async (userDoc: ReconciledUser) => {
    try {
      const newStatus = !userDoc.ativo;
      const targetDocId = userDoc.authUid || userDoc.uid || userDoc.docId || userDoc.uid;
      const uRef = doc(db, "usuarios", targetDocId);
      await updateDoc(uRef, {
        ativo: newStatus,
        updatedAt: serverTimestamp(),
      });

      if (userDoc.perfil === "ACS" && userDoc.unidadeId) {
        await recordAuditLog({
          tipo: newStatus ? "ACS_ATIVADO" : "ACS_DESATIVADO",
          usuarioId: userProfile?.uid || "gerente",
          unidadeId: userDoc.unidadeId,
          acsId: targetDocId,
          acao: `ACS ${userDoc.nome} ${newStatus ? "ativado" : "desativado"}`,
        });
      }

      await fetchAllUsers();
      if (selectedUnitId) await fetchUnitData(selectedUnitId);
    } catch (err: any) {
      alert(`Erro ao alterar status: ${err.message}`);
    }
  };

  // Executar Migração Segura
  const handleRunMigration = async () => {
    setIsMigrating(true);
    setMigrationResult("Executando vinculação incremental dos pacientes às microáreas...");
    try {
      const res = await migrateExistingPatientsMicroareaLinks();
      setMigrationResult(`✓ Migração concluída com sucesso: ${res.updatedCount} pacientes vinculados.`);
      await fetchUnitData(selectedUnitId);
    } catch (err: any) {
      setMigrationResult(`Erro na migração: ${err.message}`);
    } finally {
      setIsMigrating(false);
    }
  };

  // Criar Acesso para Usuário Legado
  const handleCreateAccessForLegacyUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateAccessError(null);
    setCreateAccessSuccess(null);

    if (!createAccessTarget) return;

    if (!createAccessForm.senhaInicial || createAccessForm.senhaInicial.length < 8) {
      setCreateAccessError("A senha temporária deve possuir no mínimo 8 caracteres.");
      return;
    }

    if (createAccessForm.senhaInicial !== createAccessForm.confirmarSenha) {
      setCreateAccessError("A confirmação da senha não confere.");
      return;
    }

    setIsCreatingAccess(true);

    try {
      const idToken = (await supabase.auth.getSession()).data.session?.access_token || "";

      const res = await fetch("/api/admin/users/create-access", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          docId: createAccessTarget.docId || createAccessTarget.uid,
          email: createAccessTarget.email,
          nome: createAccessTarget.nome,
          perfil: createAccessTarget.perfil,
          unidadeId: createAccessTarget.unidadeId,
          senhaTemporaria: createAccessForm.senhaInicial,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao criar acesso.");

      setCreateAccessSuccess(`Acesso criado com sucesso para ${createAccessTarget.email}!`);
      setCreateAccessForm({ senhaInicial: "", confirmarSenha: "" });
      await fetchAllUsers();
      if (selectedUnitId) await fetchUnitData(selectedUnitId);
      setTimeout(() => setCreateAccessTarget(null), 1500);
    } catch (err: any) {
      setCreateAccessError(err.message || String(err));
    } finally {
      setIsCreatingAccess(false);
    }
  };

  // Redefinir Senha Temporária
  const handleDirectPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetPassError(null);
    setResetPassSuccess(null);

    if (!resetPassTarget) return;

    if (!resetPassForm.novaSenha || resetPassForm.novaSenha.length < 8) {
      setResetPassError("A nova senha temporária deve possuir no mínimo 8 caracteres.");
      return;
    }

    if (resetPassForm.novaSenha !== resetPassForm.confirmarSenha) {
      setResetPassError("A confirmação da senha não confere.");
      return;
    }

    setIsResettingPass(true);

    try {
      const idToken = (await supabase.auth.getSession()).data.session?.access_token || "";

      const res = await fetch("/api/admin/users/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          uid: resetPassTarget.authUid || resetPassTarget.uid,
          email: resetPassTarget.email,
          novaSenha: resetPassForm.novaSenha,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao redefinir senha.");

      setResetPassSuccess("Senha redefinida com sucesso.");
      setResetPassForm({ novaSenha: "", confirmarSenha: "" });
      await fetchAllUsers();
      setTimeout(() => setResetPassTarget(null), 1500);
    } catch (err: any) {
      setResetPassError(err.message || String(err));
    } finally {
      setIsResettingPass(false);
    }
  };

  const selectedUnitObj = units.find((u) => u.id === selectedUnitId);

  if (role === "ACS" || userProfile?.role === "ACS") {
    return (
      <AppLayout pageTitle="Configurações e Gestão da Unidade">
        <div className="flex flex-col items-center justify-center py-16 text-center space-y-4">
          <div className="rounded-full bg-amber-100 p-4 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <Lock className="h-10 w-10" />
          </div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Acesso Não Autorizado</h2>
          <p className="max-w-md text-xs text-zinc-500">
            As configurações administrativas e a gestão de microáreas/equipe são reservadas a Gerentes de Unidade e Administradores.
          </p>
          <button
            onClick={() => router.push("/dashboard")}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 cursor-pointer"
          >
            Voltar ao Dashboard
          </button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout pageTitle="Configurações e Gestão da Unidade">
      {/* Navegação por Abas */}
      <div className="flex border-b border-zinc-200 dark:border-zinc-800 space-x-2 overflow-x-auto">
        {(role as string) === "ADMIN" && (
          <button
            onClick={() => setActiveTab("unidades")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${activeTab === "unidades"
              ? "border-blue-600 text-blue-600 dark:border-blue-500 dark:text-blue-400"
              : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
          >
            <Building2 className="h-4 w-4" />
            <span>Áreas (Unidades de Saúde)</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab("microareas")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${activeTab === "microareas"
            ? "border-blue-600 text-blue-600 dark:border-blue-500 dark:text-blue-400"
            : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
        >
          <MapPin className="h-4 w-4" />
          <span>Microáreas</span>
        </button>

        <button
          onClick={() => setActiveTab("acs")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${activeTab === "acs"
            ? "border-blue-600 text-blue-600 dark:border-blue-500 dark:text-blue-400"
            : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
        >
          <UserCheck className="h-4 w-4" />
          <span>Equipe de ACS</span>
        </button>

        <button
          onClick={() => {
            setActiveTab("cargas");
            fetchCargas();
          }}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${activeTab === "cargas"
            ? "border-blue-600 text-blue-600 dark:border-blue-500 dark:text-blue-400"
            : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          <span>Controle de Cargas</span>
        </button>

        {(role as string) === "ADMIN" && (
          <button
            onClick={() => setActiveTab("usuarios")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${activeTab === "usuarios"
              ? "border-blue-600 text-blue-600 dark:border-blue-500 dark:text-blue-400"
              : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
          >
            <Users className="h-4 w-4" />
            <span>Usuários e Perfis (ADMIN)</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab("diagnostico")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${activeTab === "diagnostico"
            ? "border-blue-600 text-blue-600 dark:border-blue-500 dark:text-blue-400"
            : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Diagnóstico</span>
        </button>

        <button
          onClick={() => setActiveTab("parametros")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${activeTab === "parametros"
            ? "border-blue-600 text-blue-600 dark:border-blue-500 dark:text-blue-400"
            : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
        >
          <Sliders className="h-4 w-4" />
          <span>Parâmetros DCNT</span>
        </button>

        {(role as string) === "ADMIN" && (
          <button
            onClick={() => {
              setActiveTab("manutencao");
              setPurgeFeedback(null);
            }}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${activeTab === "manutencao"
              ? "border-red-600 text-red-600 dark:border-red-500 dark:text-red-400"
              : "border-transparent text-zinc-500 hover:text-red-700 dark:hover:text-red-400"
              }`}
          >
            <Database className="h-4 w-4" />
            <span>Limpeza de Dados (ADMIN)</span>
          </button>
        )}
      </div>

      {/* SELETOR DE UNIDADE ATIVA (ADMIN OU FIXO GERENTE) */}
      {activeTab !== "unidades" && activeTab !== "usuarios" && activeTab !== "cargas" && activeTab !== "manutencao" && (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 flex items-center justify-between my-4">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
              Unidade de Saúde:
            </span>
          </div>

          {(role as string) === "GERENTE" || isVisitor ? (
            <span className="text-xs font-extrabold text-blue-900 bg-blue-100 dark:bg-blue-950 dark:text-blue-300 px-3 py-1 rounded-md">
              {userUnitNome || "USF Arrozal 3"} ({isVisitor ? "Somente Leitura" : "Fixo"})
            </span>
          ) : (
            <select
              value={selectedUnitId}
              onChange={(e) => setSelectedUnitId(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-900 shadow-2xs focus:border-blue-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome} ({u.codigo})
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* ABA: MICROÁREAS DA UNIDADE */}
      {activeTab === "microareas" && (
        <div className="space-y-4 my-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Microáreas da Unidade ({selectedUnitObj?.nome || "USF Arrozal 3"})
              </h2>
              <p className="text-xs text-zinc-500">
                Microáreas identificadas da planilha do e-SUS APS (ou pré-cadastradas) e seus ACS responsáveis. Quando um ACS é vinculado a uma microárea, todos os pacientes dessa microárea passam automaticamente para a carteira dele.
              </p>
            </div>
            {!isVisitor && (
              <form onSubmit={handleCreateMicroarea} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Ex: 56 ou Microárea 56"
                  value={newMicroareaCode}
                  onChange={(e) => setNewMicroareaCode(e.target.value)}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={isCreatingMicroarea || !newMicroareaCode.trim()}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Cadastrar Microárea</span>
                </button>
              </form>
            )}
          </div>

          {loadingMicroareas ? (
            <div className="p-8 text-center text-xs text-zinc-500">Carregando microáreas...</div>
          ) : microareas.length === 0 ? (
            <div className="p-8 text-center text-xs font-semibold text-zinc-500 border border-dashed border-zinc-200 rounded-xl dark:border-zinc-800">
              Nenhuma microárea cadastrada para esta unidade.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-100 bg-zinc-50 uppercase text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-400 font-bold">
                  <tr>
                    <th className="px-4 py-3">Microárea</th>
                    <th className="px-4 py-3">Área a que Pertence</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Responsável (ACS)</th>
                    <th className="px-4 py-3">Pacientes (Derivado)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 font-medium">
                  {microareas.map((m) => {
                    const assignedACS = acsUsers.find(
                      (a) => a.uid === m.acsId || a.authUid === m.acsId || a.docId === m.acsId
                    );
                    const acsDisplayName = assignedACS?.nome || m.acsNome || null;
                    const pCount = patientCounts[m.codigo] || 0;
                    return (
                      <tr key={m.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="px-4 py-3 font-extrabold text-zinc-900 dark:text-zinc-100">
                          {m.nome}
                        </td>
                        <td className="px-4 py-3 font-semibold text-blue-700 dark:text-blue-300">
                          {selectedUnitObj?.nome || "USF Arrozal 3"}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold ${m.tipoMicroarea === "NORMAL"
                            ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                            }`}>
                            {m.tipoMicroarea}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold text-zinc-800 dark:text-zinc-200">
                          {acsDisplayName ? (
                            <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                              <UserCheck className="h-3.5 w-3.5" />
                              {acsDisplayName}
                            </span>
                          ) : m.tipoMicroarea === "NORMAL" ? (
                            <span className="text-amber-600 dark:text-amber-400 font-normal">Sem ACS atribuído</span>
                          ) : (
                            <span className="text-zinc-400 font-normal">Não aplicável</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-extrabold text-zinc-900 dark:text-zinc-100">
                          {pCount} pacientes
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">Ativa</span>
                        </td>
                        <td className="px-4 py-3">
                          {isVisitor ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                              <Lock className="h-3 w-3" />
                              Somente leitura
                            </span>
                          ) : m.tipoMicroarea === "NORMAL" && (
                            <button
                              onClick={() => {
                                setEditingMicroarea(m);
                                setSelectedAcsForMicroarea(m.acsId || "");
                              }}
                              className="flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                              <span>{m.acsId ? "Alterar ACS" : "Associar ACS"}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ABA: EQUIPE DE ACS */}
      {activeTab === "acs" && (
        <div className="space-y-4 my-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Equipe de ACS ({selectedUnitObj?.nome || "USF Arrozal 3"})
              </h2>
              <p className="text-xs text-zinc-500">
                Cadastro e atribuição de responsabilidades sobre microáreas da unidade.
              </p>
            </div>

            {!isVisitor && (
              <button
                onClick={() => {
                  setNewAcsForm({
                    nome: "",
                    email: "",
                    telefone: "",
                    unidadeId: selectedUnitId,
                    senhaInicial: "Admin@123456",
                    criarAuthImediato: true,
                    microareaIds: [],
                  });
                  setQuickAcsMaInput("");
                  setShowNewAcsModal(true);
                }}
                className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                <span>Novo ACS</span>
              </button>
            )}
          </div>

          {loadingAcs ? (
            <div className="p-8 text-center text-xs text-zinc-500">Carregando profissionais ACS...</div>
          ) : acsUsers.length === 0 ? (
            <div className="p-8 text-center text-xs font-semibold text-zinc-500 border border-dashed border-zinc-200 rounded-xl dark:border-zinc-800">
              Nenhum profissional ACS cadastrado para esta unidade. Clique no botão acima para adicionar um ACS.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-100 bg-zinc-50 uppercase text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-400 font-bold">
                  <tr>
                    <th className="px-4 py-3">Nome</th>
                    <th className="px-4 py-3">E-mail</th>
                    <th className="px-4 py-3">Unidade</th>
                    <th className="px-4 py-3">Microáreas Atribuídas</th>
                    <th className="px-4 py-3">Pacientes</th>
                    <th className="px-4 py-3">Autenticação</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 font-medium">
                  {acsUsers.map((a) => {
                    const assignedMAs = microareas.filter(
                      (m) => m.acsId && (m.acsId === a.uid || m.acsId === a.authUid || m.acsId === a.docId)
                    );
                    let totalPatientsForAcs = 0;
                    assignedMAs.forEach((m) => {
                      totalPatientsForAcs += patientCounts[m.codigo] || 0;
                    });

                    const hasAuth = a.authStatus === "AUTH_OK" || a.authStatus === "AUTH_UID_DIVERGENTE" || a.authAtiva === true;

                    return (
                      <tr key={a.uid} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="px-4 py-3 font-extrabold text-zinc-900 dark:text-zinc-100">
                          {a.nome}
                        </td>
                        <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">{a.email}</td>
                        <td className="px-4 py-3 font-semibold">{selectedUnitObj?.nome || "USF Arrozal 3"}</td>
                        <td className="px-4 py-3">
                          {assignedMAs.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {assignedMAs.map((m) => (
                                <span key={m.id} className="rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 px-2 py-0.5 text-[10px] font-bold">
                                  {m.nome}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-amber-600 font-normal">Nenhuma microárea</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-extrabold text-zinc-900 dark:text-zinc-100">
                          {totalPatientsForAcs}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-extrabold ${hasAuth
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                            }`}>
                            {hasAuth ? "Ativa" : "Sem conta de login"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`font-bold ${a.ativo !== false ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                            {a.ativo !== false ? "Ativo" : "Inativo"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {isVisitor ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                              <Lock className="h-3 w-3" />
                              Somente leitura
                            </span>
                          ) : (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleOpenAssignMicroareas(a)}
                              className="flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-blue-700 cursor-pointer"
                            >
                              <MapPin className="h-3 w-3" />
                              <span>Associar Microáreas</span>
                            </button>

                            {!hasAuth ? (
                              <button
                                onClick={() => {
                                  setCreateAccessTarget(a);
                                  setCreateAccessError(null);
                                  setCreateAccessSuccess(null);
                                  setCreateAccessForm({ senhaInicial: "", confirmarSenha: "" });
                                }}
                                className="flex items-center gap-1 rounded bg-amber-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-amber-700 cursor-pointer"
                              >
                                <KeyRound className="h-3 w-3" />
                                <span>Criar Acesso</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => {
                                  setResetPassTarget(a);
                                  setResetPassError(null);
                                  setResetPassSuccess(null);
                                  setResetPassForm({ novaSenha: "", confirmarSenha: "" });
                                }}
                                className="flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] font-bold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
                              >
                                <Lock className="h-3 w-3" />
                                <span>Redefinir Senha</span>
                              </button>
                            )}

                            <button
                              onClick={() => handleToggleUserStatus(a)}
                              className={`rounded px-2 py-1 text-[11px] font-bold cursor-pointer ${a.ativo !== false
                                ? "bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950 dark:text-red-300"
                                : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300"
                                }`}
                            >
                              {a.ativo !== false ? "Desativar" : "Ativar"}
                            </button>
                          </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ABA: ÁREAS / UNIDADES DE SAÚDE (ADMIN) */}
      {activeTab === "unidades" && (role as string) === "ADMIN" && (
        <div className="space-y-4 my-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Áreas e Unidades de Saúde Cadastradas
              </h2>
              <p className="text-xs text-zinc-500">
                Gestão das Áreas de cobertura, seus Gerentes ou Responsáveis designados no banco de dados.
              </p>
            </div>

            <button
              onClick={() => setShowNewUnitModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Nova Área (Unidade)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {units.map((u) => {
              const respNome = (u as any).responsavelNome || (u as any).gerenteNome || (u.codigo === "USF-003" ? "Carlos Alberto" : "Responsável a definir");
              const respCargo = (u as any).responsavelCargo || ((u as any).gerenteNome ? "Gerente da Unidade" : "Coordenação");
              const respEmail = (u as any).gerenteEmail || "";
              const isGerente = respCargo.toLowerCase().includes("gerente");

              return (
                <div
                  key={u.id}
                  className={`rounded-xl border p-5 shadow-2xs space-y-3 transition-all ${selectedUnitId === u.id
                    ? "border-blue-500 bg-blue-50/20 dark:bg-blue-950/20 dark:border-blue-600"
                    : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                    }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">
                        {u.nome}
                      </h3>
                      <span className="text-xs font-mono text-zinc-500">
                        Código: {u.codigo} | Município: {u.municipio || "Piraí"} | Tipo: {u.tipo} | CNES: {u.cnes || "Não informado"}
                      </span>
                    </div>
                    <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      Ativa
                    </span>
                  </div>

                  <div className="border-t border-zinc-100 dark:border-zinc-800 pt-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-500 font-medium">Gerente da Unidade:</span>
                      <span className="font-extrabold text-zinc-900 dark:text-zinc-100">{respNome}</span>
                    </div>
                    {respEmail && (
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-500 font-medium">Login do Gerente:</span>
                        <span className="font-mono text-blue-600 dark:text-blue-400">{respEmail}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-500 font-medium">Cargo / Função:</span>
                      <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${isGerente
                        ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                        : "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300"
                        }`}>
                        {respCargo}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ABA: CONTROLE DE CARGA */}
      {activeTab === "cargas" && (
        <div className="space-y-4 my-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Controle de Cargas e Histórico de Uploads (e-SUS APS)
              </h2>
              <p className="text-xs text-zinc-500">
                Registro de todas as cargas contendo data, hora, responsável e contagem de novos atendimentos e pesos adicionados.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={fetchCargas}
                disabled={loadingCargas}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                {loadingCargas ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                <span>Atualizar Histórico</span>
              </button>

              {(role as string) === "ADMIN" && (
                <button
                  onClick={() => openPurgeModal("imports")}
                  disabled={isPurgingData || loadingCargas || cargasHistory.length === 0}
                  className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-700 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Apagar Todo o Histórico</span>
                </button>
              )}
            </div>
          </div>

          {purgeFeedback && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{purgeFeedback}</span>
            </div>
          )}

          {loadingCargas ? (
            <div className="p-8 text-center text-xs text-zinc-500">Carregando histórico de cargas...</div>
          ) : cargasHistory.length === 0 ? (
            <div className="p-8 text-center text-xs font-semibold text-zinc-500 border border-dashed border-zinc-200 rounded-xl dark:border-zinc-800">
              Nenhuma carga registrada no banco de dados.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-100 bg-zinc-50 uppercase text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-400 font-bold">
                  <tr>
                    <th className="px-4 py-3">Data e Hora</th>
                    <th className="px-4 py-3">Responsável pela Carga</th>
                    <th className="px-4 py-3">Área / Unidade</th>
                    <th className="px-4 py-3">Total Registros</th>
                    <th className="px-4 py-3">Novos Pacientes</th>
                    <th className="px-4 py-3">Novos Atendimentos</th>
                    <th className="px-4 py-3">Novos Pesos</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 font-medium">
                  {cargasHistory.map((c, idx) => (
                    <tr key={c.id_carga || idx} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="px-4 py-3 font-mono font-bold text-zinc-900 dark:text-zinc-100">
                        {c.data_carga} às {c.hora_carga || "00:00"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-extrabold text-zinc-900 dark:text-zinc-100">{c.responsavel_carga}</span>
                          <span className={`rounded px-1.5 py-0.2 text-[9px] font-extrabold uppercase ${c.responsavel_perfil === "ACS"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                            }`}>
                            {c.responsavel_perfil || "Gerente"}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-zinc-700 dark:text-zinc-300">
                        {c.area_nome || "USF Arrozal 3"}
                      </td>
                      <td className="px-4 py-3 font-bold text-zinc-900 dark:text-zinc-100">
                        {c.total_registros}
                      </td>
                      <td className="px-4 py-3 font-bold text-blue-600 dark:text-blue-400">
                        +{c.novos_pacientes || 0}
                      </td>
                      <td className="px-4 py-3 font-extrabold text-emerald-600 dark:text-emerald-400">
                        +{c.novos_atendimentos || 0}
                      </td>
                      <td className="px-4 py-3 font-extrabold text-purple-600 dark:text-purple-400">
                        +{c.novos_pesos || 0}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold ${c.status === "Concluído"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          }`}>
                          {c.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ABA: USUÁRIOS E PERFIS (ADMIN) */}
      {activeTab === "usuarios" && (role as string) === "ADMIN" && (
        <div className="space-y-4 my-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Gestão Server-Side de Usuários Globais
              </h2>
              <p className="text-xs text-zinc-500">
                Reconciliação e alinhamento do Supabase com o Supabase Auth real.
              </p>
            </div>

            <button
              onClick={() => setShowNewUserModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>Novo Usuário</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-100 bg-zinc-50 uppercase text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-400 font-bold">
                <tr>
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">E-mail</th>
                  <th className="px-4 py-3">Perfil</th>
                  <th className="px-4 py-3">Unidade de Saúde</th>
                  <th className="px-4 py-3">Autenticação</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 font-medium">
                {allUsers.map((u) => {
                  const hasAuth = u.authStatus === "AUTH_OK" || u.authStatus === "AUTH_UID_DIVERGENTE";
                  const unitObj = units.find((unit) => unit.id === u.unidadeId);
                  const unitDisplayName = unitObj ? unitObj.nome : u.unidadeId || "Global";

                  return (
                    <tr key={u.uid || u.email}>
                      <td className="px-4 py-3 font-extrabold text-zinc-900 dark:text-zinc-100">{u.nome}</td>
                      <td className="px-4 py-3">{u.email}</td>
                      <td className="px-4 py-3 font-bold">{u.perfil}</td>
                      <td className="px-4 py-3 font-semibold">{unitDisplayName}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold ${hasAuth
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          }`}>
                          {hasAuth ? "Ativa" : "Sem conta de login"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`font-bold ${u.ativo !== false ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                          {u.ativo !== false ? "Ativo" : "Inativo"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {!hasAuth ? (
                            <button
                              onClick={() => {
                                setCreateAccessTarget(u);
                                setCreateAccessError(null);
                                setCreateAccessSuccess(null);
                                setCreateAccessForm({ senhaInicial: "", confirmarSenha: "" });
                              }}
                              className="flex items-center gap-1 rounded bg-amber-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-amber-700 cursor-pointer"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>Criar Acesso</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => {
                                setResetPassTarget(u);
                                setResetPassError(null);
                                setResetPassSuccess(null);
                                setResetPassForm({ novaSenha: "", confirmarSenha: "" });
                              }}
                              className="flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] font-bold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
                            >
                              <Lock className="h-3 w-3" />
                              <span>Redefinir Senha</span>
                            </button>
                          )}

                          <button
                            onClick={() => handleToggleUserStatus(u)}
                            className={`rounded px-2 py-1 text-[11px] font-bold cursor-pointer ${u.ativo !== false
                              ? "bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950 dark:text-red-300"
                              : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300"
                              }`}
                          >
                            {u.ativo !== false ? "Desativar" : "Ativar"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA: DIAGNÓSTICO E RECONCILIAÇÃO DE VÍNCULOS */}
      {activeTab === "diagnostico" && (
        <div className="space-y-4 my-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Diagnóstico Territorial e Vínculo Paciente ↔ Microárea ↔ ACS
              </h2>
              <p className="text-xs text-zinc-500">
                Auditoria em tempo real das microáreas, cobertura de ACS e sincronização dos pacientes importados do e-SUS APS.
              </p>
            </div>
            {!isVisitor && (
              <button
                onClick={handleRunMigration}
                disabled={isMigrating}
                className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 cursor-pointer disabled:opacity-50"
              >
                {isMigrating ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                <span>Sincronizar Pacientes e Microáreas</span>
              </button>
            )}
          </div>

          {migrationResult && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs font-semibold text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
              {migrationResult}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Total de Pacientes na Unidade</span>
              <p className="text-2xl font-extrabold text-zinc-900 dark:text-zinc-100 mt-1">
                {unitDiag?.totalPacientes ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Microáreas Mapeadas</span>
              <p className="text-2xl font-extrabold text-blue-600 dark:text-blue-400 mt-1">
                {unitDiag?.totalMicroareas ?? microareas.length}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Microáreas sem ACS</span>
              <p className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">
                {unitDiag?.microareasSemACS ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Pacientes Sem Microárea</span>
              <p className="text-2xl font-extrabold text-red-600 dark:text-red-400 mt-1">
                {unitDiag?.pacientesSemMicroarea ?? 0}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900 space-y-2 text-xs text-zinc-600 dark:text-zinc-300">
            <h3 className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Info className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Como funciona o vínculo ACS ↔ Microárea ↔ Pacientes
            </h3>
            <p>
              1. <strong>Importação do CSV e-SUS APS:</strong> Os pacientes são importados com sua coluna{" "}
              <code>Microárea</code> (ex.: <code>&quot;56&quot;</code> → <code>Microárea 56</code>), mesmo que o ACS daquela microárea ainda não tenha sido cadastrado.
            </p>
            <p>
              2. <strong>Cadastro e Associação do ACS:</strong> Quando você souber qual ACS é responsável por cada microárea, basta cadastrá-lo na aba <strong>Equipe de ACS</strong> e vinculá-lo à sua microárea na aba <strong>Microáreas</strong>.
            </p>
            <p>
              3. <strong>Visualização Automática por Login:</strong> Assim que o ACS fizer login, o sistema filtra automaticamente o Dashboard, a lista de Pacientes e o Território para exibir exclusivamente os pacientes da(s) microárea(s) sob responsabilidade daquele ACS.
            </p>
          </div>
        </div>
      )}

      {/* ABA: PARÂMETROS CLÍNICOS E DE BUSCA ATIVA DCNT */}
      {activeTab === "parametros" && (
        <div className="space-y-4 my-4">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Parâmetros Clínicos e Regras de Busca Ativa (DCNT)
            </h2>
            <p className="text-xs text-zinc-500">
              Configure os pontos de corte, prazos de acompanhamento e pesos de prioridade utilizados pelo Dashboard, Filtros e Importador do e-SUS APS.
            </p>
          </div>

          {paramsSavedMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
              {paramsSavedMessage}
            </div>
          )}

          <form onSubmit={handleSaveParameters} className="space-y-6">
            <fieldset disabled={isVisitor} className="space-y-6 disabled:opacity-80">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Prazos de Monitoramento */}
              <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  1. Prazos de Acompanhamento (Meses)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Máx. Meses sem PA
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={36}
                      value={params.monthsWithoutPA}
                      onChange={(e) => setParams({ ...params, monthsWithoutPA: Number(e.target.value) })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Máx. Meses sem Visita ACS
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={params.monthsWithoutVisit}
                      onChange={(e) => setParams({ ...params, monthsWithoutVisit: Number(e.target.value) })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Máx. Meses sem Consulta Médica
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={36}
                      value={params.monthsWithoutMedicalCare ?? 6}
                      onChange={(e) => setParams({ ...params, monthsWithoutMedicalCare: Number(e.target.value) })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                </div>
              </div>

              {/* Pontos de Corte Clínicos */}
              <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  2. Pontos de Corte Clínicos e Antropométricos
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      PA Sistólica Alterada (≥ mmHg)
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={220}
                      value={params.systolicAlteradaCutoff ?? 140}
                      onChange={(e) => setParams({ ...params, systolicAlteradaCutoff: Number(e.target.value) })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      PA Diastólica Alterada (≥ mmHg)
                    </label>
                    <input
                      type="number"
                      min={60}
                      max={140}
                      value={params.diastolicAlteradaCutoff ?? 90}
                      onChange={(e) => setParams({ ...params, diastolicAlteradaCutoff: Number(e.target.value) })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Idade Idoso (≥ anos)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={80}
                      value={params.elderlyAgeCutoff}
                      onChange={(e) => setParams({ ...params, elderlyAgeCutoff: Number(e.target.value) })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Corte Criança 1ª Infância (≤ anos)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={params.childUnder2AgeCutoff ?? 2}
                      onChange={(e) => setParams({ ...params, childUnder2AgeCutoff: Number(e.target.value) })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      IMC Sobrepeso (≥ kg/m²)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={20}
                      max={35}
                      value={params.overweightImcCutoff}
                      onChange={(e) => setParams({ ...params, overweightImcCutoff: Number(e.target.value) })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      IMC Obesidade (≥ kg/m²)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={25}
                      max={45}
                      value={params.obesityImcCutoff}
                      onChange={(e) => setParams({ ...params, obesityImcCutoff: Number(e.target.value) })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Pesos da Pontuação de Prioridade */}
            <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                3. Pesos da Pontuação de Busca Ativa
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Peso: PA Alterada
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={params.priorityWeights.alteredPA}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        priorityWeights: { ...params.priorityWeights, alteredPA: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Peso: PA Desatualizada
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={params.priorityWeights.outdatedPA ?? 2}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        priorityWeights: { ...params.priorityWeights, outdatedPA: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Peso: Sem Visita ACS
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={params.priorityWeights.outdatedVisit}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        priorityWeights: { ...params.priorityWeights, outdatedVisit: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Peso: Idoso
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={params.priorityWeights.elderly}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        priorityWeights: { ...params.priorityWeights, elderly: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Peso: Criança (0-2 anos)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={params.priorityWeights.childUnder2 ?? 6}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        priorityWeights: { ...params.priorityWeights, childUnder2: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Peso: Obesidade
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={params.priorityWeights.obesity ?? 1}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        priorityWeights: { ...params.priorityWeights, obesity: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.childUnder2HighPriority ?? true}
                    onChange={(e) => setParams({ ...params, childUnder2HighPriority: e.target.checked })}
                    className="h-4 w-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Definir automaticamente <strong className="text-red-600 dark:text-red-400">Alta Prioridade</strong> para Crianças de até 2 anos (Primeira Infância / Puericultura)
                  </span>
                </label>
              </div>
            </div>

            {/* Boas Práticas — Indicadores de Diabetes e Hipertensão (Grau de Atenção do ACS) */}
            {(() => {
              const bp = params.boasPraticas ?? DEFAULT_DCNT_PARAMETERS.boasPraticas!;
              const updateBp = (patch: Partial<typeof bp>) =>
                setParams({
                  ...params,
                  boasPraticas: { ...bp, ...patch },
                });

              return (
                <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                        4. Boas Práticas — Diabetes e Hipertensão (Grau de Atenção do ACS)
                      </h3>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Define os prazos operacionais e regras que determinam o grau de atenção do ACS para pacientes com HAS ou DM.
                      </p>
                    </div>
                    <span className="text-xs font-bold text-blue-700 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-300 px-2.5 py-1 rounded-lg">
                      6 Boas Práticas Clínicas (A a F)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {/* A */}
                    <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-blue-600 text-[11px] font-extrabold text-white">
                          A
                        </span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          Consulta médica ou de enfermagem (presencial/remota)
                        </span>
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-500 mb-1">Prazo de validade (meses)</label>
                        <input
                          type="number"
                          min={1}
                          max={36}
                          value={bp.monthsA}
                          onChange={(e) => updateBp({ monthsA: Number(e.target.value) })}
                          className="w-full rounded-lg border border-zinc-300 bg-white p-1.5 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        />
                      </div>
                    </div>

                    {/* B */}
                    <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-blue-600 text-[11px] font-extrabold text-white">
                          B
                        </span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          Registro de aferição de pressão arterial
                        </span>
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-500 mb-1">Prazo de validade (meses)</label>
                        <input
                          type="number"
                          min={1}
                          max={36}
                          value={bp.monthsB}
                          onChange={(e) => updateBp({ monthsB: Number(e.target.value) })}
                          className="w-full rounded-lg border border-zinc-300 bg-white p-1.5 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        />
                      </div>
                    </div>

                    {/* C */}
                    <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-blue-600 text-[11px] font-extrabold text-white">
                          C
                        </span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          Registro simultâneo de peso e altura
                        </span>
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-500 mb-1">Prazo de validade (meses)</label>
                        <input
                          type="number"
                          min={1}
                          max={36}
                          value={bp.monthsC}
                          onChange={(e) => updateBp({ monthsC: Number(e.target.value) })}
                          className="w-full rounded-lg border border-zinc-300 bg-white p-1.5 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        />
                      </div>
                    </div>

                    {/* D */}
                    <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-blue-600 text-[11px] font-extrabold text-white">
                          D
                        </span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          Visitas domiciliares por ACS/TACS
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] text-zinc-500 mb-1">Prazo (meses)</label>
                          <input
                            type="number"
                            min={1}
                            max={36}
                            value={bp.monthsD}
                            onChange={(e) => updateBp({ monthsD: Number(e.target.value) })}
                            className="w-full rounded-lg border border-zinc-300 bg-white p-1.5 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-500 mb-1">Mín. visitas</label>
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={bp.minVisitsD}
                            onChange={(e) => updateBp({ minVisitsD: Number(e.target.value) })}
                            className="w-full rounded-lg border border-zinc-300 bg-white p-1.5 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-500 mb-1">Interv. (dias)</label>
                          <input
                            type="number"
                            min={1}
                            max={180}
                            value={bp.minIntervalDaysD}
                            onChange={(e) => updateBp({ minIntervalDaysD: Number(e.target.value) })}
                            className="w-full rounded-lg border border-zinc-300 bg-white p-1.5 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                          />
                        </div>
                      </div>
                    </div>

                    {/* E */}
                    <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-blue-600 text-[11px] font-extrabold text-white">
                          E
                        </span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          Solicitação de hemoglobina glicada (realizada/avaliada)
                        </span>
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-500 mb-1">Prazo de validade (meses)</label>
                        <input
                          type="number"
                          min={1}
                          max={36}
                          value={bp.monthsE}
                          onChange={(e) => updateBp({ monthsE: Number(e.target.value) })}
                          className="w-full rounded-lg border border-zinc-300 bg-white p-1.5 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        />
                      </div>
                    </div>

                    {/* F */}
                    <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-blue-600 text-[11px] font-extrabold text-white">
                          F
                        </span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          Avaliação dos pés realizada
                        </span>
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-500 mb-1">Prazo de validade (meses)</label>
                        <input
                          type="number"
                          min={1}
                          max={36}
                          value={bp.monthsF}
                          onChange={(e) => updateBp({ monthsF: Number(e.target.value) })}
                          className="w-full rounded-lg border border-zinc-300 bg-white p-1.5 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Cortes do Grau de Atenção baseados em pendências */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                        Grau de Atenção Alto (≥ número de práticas pendentes)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={bp.highAttentionMinPending ?? 3}
                        onChange={(e) => updateBp({ highAttentionMinPending: Number(e.target.value) })}
                        className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                        Grau de Atenção Moderado (= número de práticas pendentes)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={bp.mediumAttentionMinPending ?? 2}
                        onChange={(e) => updateBp({ mediumAttentionMinPending: Number(e.target.value) })}
                        className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                      />
                    </div>
                  </div>

                  <div className="pt-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bp.applyEFOnlyToDiabetes ?? false}
                        onChange={(e) => updateBp({ applyEFOnlyToDiabetes: e.target.checked })}
                        className="h-4 w-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Aplicar práticas E (HbA1c) e F (Avaliação dos Pés) apenas para pacientes com Diabetes Mellitus (DM)
                      </span>
                    </label>
                  </div>
                </div>
              );
            })()}

            </fieldset>

            <div className="flex justify-end">
              {isVisitor ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Alteração de parâmetros bloqueada no Modo Visitante</span>
                </span>
              ) : (
                <button
                  type="submit"
                  disabled={isSavingParams}
                  className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 cursor-pointer disabled:opacity-50"
                >
                  {isSavingParams ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  <span>Salvar Parâmetros no Supabase</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* ABA: LIMPEZA E MANUTENÇÃO DE DADOS (EXCLUSIVO ADMIN) */}
      {activeTab === "manutencao" && (role as string) === "ADMIN" && (
        <div className="space-y-4 my-4">
          <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 dark:border-red-900/60 dark:bg-red-950/30 flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-red-900 dark:text-red-200">
                Administração e Limpeza Global de Dados (Exclusivo ADMIN)
              </h2>
              <p className="text-xs text-red-800 dark:text-red-300 mt-0.5">
                Estas ações afetam todas as Unidades de Saúde cadastradas no sistema e são irreversíveis. Unidades, microáreas, usuários e parâmetros clínicos DCNT não são removidos.
              </p>
            </div>
          </div>

          {purgeFeedback && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{purgeFeedback}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: Apagar Todos os Pacientes */}
            <div className="rounded-xl border border-red-200 bg-white p-5 shadow-2xs dark:border-red-900/40 dark:bg-zinc-900 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-red-100 p-2 text-red-600 dark:bg-red-950 dark:text-red-400">
                    <Users className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">
                    Apagar Todos os Pacientes
                  </h3>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Remove permanentemente todos os pacientes cadastrados de todas as unidades de saúde, incluindo prontuários, medições de pressão arterial, antropometria, atendimentos, ações dos ACS e observações da gerência.
                </p>
                <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  Preserva: Unidades de Saúde, Microáreas, Equipe de ACS/Usuários, Parâmetros DCNT e Histórico de Cargas.
                </p>
              </div>

              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => openPurgeModal("patients")}
                  disabled={isPurgingData}
                  className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-700 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Apagar Todos os Pacientes</span>
                </button>
              </div>
            </div>

            {/* Card 2: Apagar Todo o Histórico de Cargas */}
            <div className="rounded-xl border border-red-200 bg-white p-5 shadow-2xs dark:border-red-900/40 dark:bg-zinc-900 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-red-100 p-2 text-red-600 dark:bg-red-950 dark:text-red-400">
                    <FileSpreadsheet className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">
                    Apagar Todo o Histórico de Cargas
                  </h3>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Remove permanentemente todos os registros de importações exibidos no Controle de Cargas e no Histórico de Importações do e-SUS APS ({cargasHistory.length} registro(s) recente(s)).
                </p>
                <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  Preserva: Todos os pacientes cadastrados, suas medições clínicas, Unidades de Saúde, Microáreas e Usuários.
                </p>
              </div>

              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => openPurgeModal("imports")}
                  disabled={isPurgingData}
                  className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-700 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Apagar Todo o Histórico de Cargas</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: NOVO USUÁRIO (GERENTE / ADMIN / ACS) */}
      {showNewUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Cadastrar Novo Usuário (Gerente / Admin / ACS)
            </h3>

            {userCreationError && (
              <div className="p-3 rounded-lg bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300 text-xs font-medium">
                {userCreationError}
              </div>
            )}

            {userCreationSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 text-xs font-medium">
                {userCreationSuccess}
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-3 text-xs font-medium">
              <div>
                <label className="block font-semibold mb-1">Nome Completo *:</label>
                <input
                  type="text"
                  placeholder="Ex: Maria da Silva"
                  value={newUserForm.nome}
                  onChange={(e) => setNewUserForm({ ...newUserForm, nome: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">E-mail corporativo *:</label>
                <input
                  type="email"
                  placeholder="maria.gerente@usf.gov.br"
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Perfil do Usuário *:</label>
                <select
                  value={newUserForm.perfil}
                  onChange={(e) => setNewUserForm({ ...newUserForm, perfil: e.target.value as any })}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 font-bold cursor-pointer"
                >
                  <option value="GERENTE">GERENTE DE UNIDADE</option>
                  <option value="ACS">ACS (AGENTE COMUNITÁRIO)</option>
                  <option value="VISITANTE">VISITANTE (SOMENTE LEITURA)</option>
                  <option value="ADMIN">ADMINISTRADOR GLOBAL</option>
                </select>
              </div>

              {newUserForm.perfil !== "ADMIN" && (
                <div>
                  <label className="block font-semibold mb-1">Unidade de Saúde *:</label>
                  <select
                    value={newUserForm.unidadeId || selectedUnitId}
                    onChange={(e) => setNewUserForm({ ...newUserForm, unidadeId: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                    required
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nome} ({u.codigo})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">Senha Inicial * (mínimo 8 caracteres):</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={newUserForm.senhaInicial}
                  onChange={(e) => setNewUserForm({ ...newUserForm, senhaInicial: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Confirmar Senha Inicial *:</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={newUserForm.confirmarSenha}
                  onChange={(e) => setNewUserForm({ ...newUserForm, confirmarSenha: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewUserModal(false)}
                  disabled={isCreatingUser}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingUser}
                  className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-1.5 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isCreatingUser && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Criar Usuário</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NOVO ACS */}
      {showNewAcsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 my-8">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Cadastrar Novo Agente Comunitário de Saúde (ACS)
            </h3>

            <form onSubmit={handleCreateAcs} className="space-y-3 text-xs font-medium">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Nome Completo *:</label>
                  <input
                    type="text"
                    placeholder="Ex: Maria da Silva"
                    value={newAcsForm.nome}
                    onChange={(e) => setNewAcsForm({ ...newAcsForm, nome: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">E-mail de Login *:</label>
                  <input
                    type="email"
                    placeholder="maria.silva@usf.gov.br"
                    value={newAcsForm.email}
                    onChange={(e) => setNewAcsForm({ ...newAcsForm, email: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Telefone (Opcional):</label>
                  <input
                    type="text"
                    placeholder="(24) 99999-8888"
                    value={newAcsForm.telefone}
                    onChange={(e) => setNewAcsForm({ ...newAcsForm, telefone: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Unidade de Saúde:</label>
                  {(role as string) === "GERENTE" ? (
                    <input
                      type="text"
                      value={selectedUnitObj?.nome || "USF Arrozal 3"}
                      disabled
                      className="w-full rounded-lg border border-zinc-300 bg-zinc-100 p-2 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 font-bold"
                    />
                  ) : (
                    <select
                      value={newAcsForm.unidadeId || selectedUnitId}
                      onChange={(e) => setNewAcsForm({ ...newAcsForm, unidadeId: e.target.value })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                      required
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nome} ({u.codigo})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newAcsForm.criarAuthImediato}
                    onChange={(e) => setNewAcsForm({ ...newAcsForm, criarAuthImediato: e.target.checked })}
                    className="rounded border-zinc-300"
                  />
                  <span>Criar conta de login com senha de acesso imediatamente</span>
                </label>
              </div>

              {newAcsForm.criarAuthImediato && (
                <div>
                  <label className="block font-semibold mb-1">Senha Inicial de Acesso * (mínimo 8 dígitos):</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={newAcsForm.senhaInicial}
                    onChange={(e) => setNewAcsForm({ ...newAcsForm, senhaInicial: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    required
                  />
                </div>
              )}

              {/* Seção: Microáreas de Responsabilidade deste ACS */}
              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    Atribuir Microáreas para este ACS:
                  </label>
                  <span className="text-[11px] text-zinc-500 font-semibold">
                    {newAcsForm.microareaIds.length} microárea(s) marcada(s)
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500">
                  O Gerente pode selecionar uma ou mais microáreas já cadastradas ou digitar o código abaixo para criar e incluir no mesmo instante:
                </p>

                {/* Adição rápida de nova microárea dentro do formulário de criação de ACS */}
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Nova microárea (ex: 57)"
                    value={quickAcsMaInput}
                    onChange={(e) => setQuickAcsMaInput(e.target.value)}
                    className="flex-1 rounded-lg border border-zinc-300 bg-zinc-50 p-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!quickAcsMaInput.trim()) return;
                      const activeUnit = normalizeUnitId(
                        (role as string) === "GERENTE" ? (userUnitId || selectedUnitId) : (newAcsForm.unidadeId || selectedUnitId)
                      );
                      try {
                        const { microareaId } = await ensureUnitMicroareaInStore(activeUnit, quickAcsMaInput.trim());
                        await fetchUnitData(activeUnit);
                        setNewAcsForm((prev) => ({
                          ...prev,
                          microareaIds: prev.microareaIds.includes(microareaId) ? prev.microareaIds : [...prev.microareaIds, microareaId],
                        }));
                        setQuickAcsMaInput("");
                      } catch (err: any) {
                        alert(`Erro ao adicionar microárea: ${err.message}`);
                      }
                    }}
                    className="flex items-center gap-1 rounded-lg bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-700 dark:hover:bg-zinc-600 px-3 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+ Adicionar</span>
                  </button>
                </div>

                {/* Lista de Microáreas com Checkbox */}
                <div className="max-h-36 overflow-y-auto space-y-1.5 border border-zinc-200 dark:border-zinc-800 rounded-xl p-2.5 bg-zinc-50/50 dark:bg-zinc-900/50">
                  {microareas.filter((m) => m.tipoMicroarea === "NORMAL").length === 0 ? (
                    <p className="text-[11px] text-zinc-400 p-2 text-center">
                      Nenhuma microárea cadastrada nesta unidade. Use o campo acima para criar.
                    </p>
                  ) : (
                    microareas
                      .filter((m) => m.tipoMicroarea === "NORMAL")
                      .map((m) => {
                        const isChecked = newAcsForm.microareaIds.includes(m.id) || newAcsForm.microareaIds.includes(m.codigo);
                        return (
                          <label
                            key={m.id}
                            className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer transition-all ${isChecked
                              ? "border-blue-500 bg-blue-50/60 dark:bg-blue-950/40"
                              : "border-zinc-200 dark:border-zinc-800 hover:bg-white dark:hover:bg-zinc-800"
                              }`}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setNewAcsForm((prev) => ({
                                    ...prev,
                                    microareaIds: checked
                                      ? [...prev.microareaIds, m.id]
                                      : prev.microareaIds.filter((id) => id !== m.id && id !== m.codigo),
                                  }));
                                }}
                                className="rounded border-zinc-300"
                              />
                              <span className="font-extrabold text-zinc-900 dark:text-zinc-100">{m.nome}</span>
                            </div>
                            <span className="text-[10px] text-zinc-500">
                              {m.acsNome ? `Atual: ${m.acsNome}` : "Livre"}
                            </span>
                          </label>
                        );
                      })
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewAcsModal(false)}
                  disabled={isCreatingAcs}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingAcs}
                  className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-1.5 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isCreatingAcs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Salvar e Atribuir ACS</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ASSOCIAR MICROÁREAS AO ACS */}
      {assignAcsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Associar Microáreas - {assignAcsTarget.nome}
            </h3>
            <p className="text-xs text-zinc-500">
              Selecione as microáreas da {selectedUnitObj?.nome || "USF Arrozal 3"} sob a responsabilidade deste ACS ou crie novas sob demanda.
            </p>

            {/* Adição rápida de microárea sob demanda para este ACS */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 p-3 space-y-2">
              <label className="block text-xs font-bold text-zinc-800 dark:text-zinc-200">
                Cadastrar nova microárea sob demanda para {assignAcsTarget.nome}:
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Código da microárea (ex: 57)"
                  value={quickMicroareaCode}
                  onChange={(e) => setQuickMicroareaCode(e.target.value)}
                  className="flex-1 rounded-lg border border-zinc-300 bg-white p-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="button"
                  disabled={isAddingQuickMa || !quickMicroareaCode.trim()}
                  onClick={handleQuickAddMicroareaToAcs}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {isAddingQuickMa ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>+ Criar e Atribuir</span>
                </button>
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto space-y-2 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3">
              {microareas
                .filter((m) => m.tipoMicroarea === "NORMAL")
                .map((m) => {
                  const isAssigned = selectedMicroareaIdsForAcs.includes(m.id);
                  const isOtherAcs = m.acsId && m.acsId !== assignAcsTarget.uid;

                  return (
                    <div
                      key={m.id}
                      onClick={() => handleToggleMicroareaCheckbox(m)}
                      className={`flex items-center justify-between p-2.5 rounded-lg border text-xs cursor-pointer transition-all ${isAssigned
                        ? "border-blue-500 bg-blue-50/50 dark:bg-blue-950/40"
                        : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isAssigned}
                          onChange={() => { }}
                          className="rounded border-zinc-300"
                        />
                        <span className="font-extrabold text-zinc-900 dark:text-zinc-100">{m.nome}</span>
                      </div>

                      <div>
                        {isOtherAcs ? (
                          <span className="text-[10px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-950 dark:text-amber-300 px-2 py-0.5 rounded">
                            Atual: {m.acsNome || "Outro ACS"} (Clique para transferir)
                          </span>
                        ) : isAssigned ? (
                          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950 dark:text-emerald-300 px-2 py-0.5 rounded">
                            Atribuída a este ACS
                          </span>
                        ) : (
                          <span className="text-[10px] text-zinc-400">Disponível</span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setAssignAcsTarget(null)}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  Concluir
                </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFLITO / CONFIRMAÇÃO DE TRANSFERÊNCIA DE RESPONSABILIDADE */}
      {transferConflictPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 border border-amber-200 dark:border-amber-900/60 space-y-4">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 font-extrabold text-base">
              <AlertTriangle className="h-6 w-6 text-amber-600 dark:text-amber-400" />
              <h3>Transferência de Responsabilidade</h3>
            </div>

            <p className="text-xs text-zinc-700 dark:text-zinc-300">
              A <strong>{transferConflictPrompt.microareaNome}</strong> já possui um ACS responsável:
              <br />
              <strong className="text-amber-700 dark:text-amber-300 font-extrabold">{transferConflictPrompt.existingAcsNome}</strong>.
              <br /><br />
              Deseja transferir a responsabilidade desta microárea para <strong>{assignAcsTarget?.nome}</strong>?
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setTransferConflictPrompt(null)}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmTransferMicroarea}
                className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer"
              >
                <ArrowRightLeft className="h-4 w-4" />
                <span>Transferir Responsabilidade</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CRIAR ACESSO SUPABASE AUTH */}
      {createAccessTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Criar Acesso Supabase Auth – {createAccessTarget.nome}
            </h3>

            <div className="rounded-lg bg-zinc-50 dark:bg-zinc-800/50 p-3 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-500 font-semibold">Nome:</span>
                <span className="font-extrabold text-zinc-900 dark:text-zinc-100">{createAccessTarget.nome}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500 font-semibold">E-mail:</span>
                <span className="font-bold text-zinc-800 dark:text-zinc-200">{createAccessTarget.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500 font-semibold">Unidade de Saúde:</span>
                <span className="font-bold text-blue-600 dark:text-blue-400">
                  {selectedUnitObj?.nome || createAccessTarget.unidadeId || "USF Arrozal 3"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500 font-semibold">Perfil:</span>
                <span className="font-bold text-purple-600 dark:text-purple-400">{createAccessTarget.perfil || "ACS"}</span>
              </div>
            </div>

            {createAccessError && (
              <div className="p-3 rounded-lg bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300 text-xs font-medium">
                {createAccessError}
              </div>
            )}

            {createAccessSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 text-xs font-medium">
                {createAccessSuccess}
              </div>
            )}

            <form onSubmit={handleCreateAccessForLegacyUser} className="space-y-3 text-xs font-medium">
              <div>
                <label className="block font-semibold mb-1">Senha Temporária * (mínimo 8 caracteres):</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={createAccessForm.senhaInicial}
                  onChange={(e) => setCreateAccessForm({ ...createAccessForm, senhaInicial: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Confirmar Senha *:</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={createAccessForm.confirmarSenha}
                  onChange={(e) => setCreateAccessForm({ ...createAccessForm, confirmarSenha: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  required
                />
              </div>

              <div>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    defaultChecked={true}
                    className="rounded border-zinc-300"
                  />
                  <span>Exigir alteração de senha no primeiro acesso</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateAccessTarget(null)}
                  disabled={isCreatingAccess}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingAccess}
                  className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-1.5 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isCreatingAccess && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Criar Acesso</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REDEFINIR SENHA TEMPORÁRIA */}
      {resetPassTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Redefinir Senha Temporária - {resetPassTarget.nome}
            </h3>

            {resetPassError && (
              <div className="p-3 rounded-lg bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300 text-xs font-medium">
                {resetPassError}
              </div>
            )}

            {resetPassSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 text-xs font-medium">
                {resetPassSuccess}
              </div>
            )}

            <form onSubmit={handleDirectPasswordReset} className="space-y-3 text-xs font-medium">
              <div>
                <label className="block font-semibold mb-1">Nova Senha Temporária * (mínimo 8 caracteres):</label>
                <input
                  type="password"
                  value={resetPassForm.novaSenha}
                  onChange={(e) => setResetPassForm({ ...resetPassForm, novaSenha: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Confirmar Nova Senha *:</label>
                <input
                  type="password"
                  value={resetPassForm.confirmarSenha}
                  onChange={(e) => setResetPassForm({ ...resetPassForm, confirmarSenha: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetPassTarget(null)}
                  disabled={isResettingPass}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isResettingPass}
                  className="rounded-lg bg-blue-600 px-4 py-1.5 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  Definir Nova Senha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ASSOCIAR ACS À MICROÁREA DIRETO DA TABELA */}
      {editingMicroarea && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Associar ACS Responsável - {editingMicroarea.nome}
            </h3>

            <div className="space-y-3 text-xs font-medium">
              <div>
                <label className="block font-semibold mb-1">Selecione o ACS Responsável:</label>
                <select
                  value={selectedAcsForMicroarea}
                  onChange={(e) => setSelectedAcsForMicroarea(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                >
                  <option value="">Nenhum (Sem ACS atribuído)</option>
                  {acsUsers.map((a) => (
                    <option key={a.uid} value={a.uid}>
                      {a.nome} ({a.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setEditingMicroarea(null)}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSaveMicroareaAcs}
                  className="rounded-lg bg-blue-600 px-4 py-1.5 text-white font-bold cursor-pointer"
                >
                  Salvar Associação
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: NOVA ÁREA (UNIDADE DE SAÚDE) */}
      {showNewUnitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 my-8">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Cadastrar Nova Área / Unidade de Saúde (Piraí)
            </h3>

            <form onSubmit={handleCreateUnit} className="space-y-3 text-xs font-medium">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Nome da Área / Unidade *:</label>
                  <input
                    type="text"
                    placeholder="Ex: USF Piraí Centro"
                    value={newUnitForm.nome}
                    onChange={(e) => setNewUnitForm({ ...newUnitForm, nome: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Código da Área *:</label>
                  <input
                    type="text"
                    placeholder="Ex: USF-001"
                    value={newUnitForm.codigo}
                    onChange={(e) => setNewUnitForm({ ...newUnitForm, codigo: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 font-mono"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Município:</label>
                  <input
                    type="text"
                    placeholder="Ex: Piraí"
                    value={newUnitForm.municipio}
                    onChange={(e) => setNewUnitForm({ ...newUnitForm, municipio: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold mb-1">CNES:</label>
                    <input
                      type="text"
                      placeholder="Ex: 1234567"
                      value={newUnitForm.cnes}
                      onChange={(e) => setNewUnitForm({ ...newUnitForm, cnes: e.target.value })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Tipo:</label>
                    <select
                      value={newUnitForm.tipo}
                      onChange={(e) => setNewUnitForm({ ...newUnitForm, tipo: e.target.value })}
                      className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                    >
                      <option value="USF">USF</option>
                      <option value="UBS">UBS</option>
                      <option value="UBDS">UBDS</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Responsável / Gerente da Unidade *:</label>
                  <input
                    type="text"
                    placeholder="Ex: Dr. Marcelo Rocha"
                    value={newUnitForm.responsavelNome}
                    onChange={(e) => setNewUnitForm({ ...newUnitForm, responsavelNome: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Cargo / Função:</label>
                  <input
                    type="text"
                    placeholder="Ex: Gerente da Unidade"
                    value={newUnitForm.responsavelCargo}
                    onChange={(e) => setNewUnitForm({ ...newUnitForm, responsavelCargo: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newUnitForm.criarGerenteImediato}
                    onChange={(e) => setNewUnitForm({ ...newUnitForm, criarGerenteImediato: e.target.checked })}
                    className="rounded border-zinc-300"
                  />
                  <span>Criar imediatamente conta de login no sistema para o Gerente desta Unidade</span>
                </label>

                {newUnitForm.criarGerenteImediato && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-blue-50/50 dark:bg-blue-950/30 p-3 rounded-xl border border-blue-200 dark:border-blue-900">
                    <div>
                      <label className="block font-semibold mb-1 text-[11px]">E-mail de Login do Gerente *:</label>
                      <input
                        type="email"
                        placeholder="gerente@dcntsaude.gov.br"
                        value={newUnitForm.gerenteEmail}
                        onChange={(e) => setNewUnitForm({ ...newUnitForm, gerenteEmail: e.target.value })}
                        className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 text-xs"
                        required={newUnitForm.criarGerenteImediato}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1 text-[11px]">Senha Inicial do Gerente * (mín. 8 dígitos):</label>
                      <input
                        type="password"
                        placeholder="••••••••"
                        value={newUnitForm.gerenteSenha}
                        onChange={(e) => setNewUnitForm({ ...newUnitForm, gerenteSenha: e.target.value })}
                        className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 text-xs"
                        required={newUnitForm.criarGerenteImediato}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewUnitModal(false)}
                  disabled={isCreatingUnit}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingUnit}
                  className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-1.5 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isCreatingUnit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Salvar Área e Gerente</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRMAÇÃO DE LIMPEZA GLOBAL (EXCLUSIVO ADMIN) */}
      {purgeModalTarget && (role as string) === "ADMIN" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 border border-red-200 dark:border-red-900/60 space-y-4">
            <div className="flex items-center gap-3 text-red-700 dark:text-red-400">
              <div className="rounded-full bg-red-100 p-2.5 dark:bg-red-950">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-zinc-900 dark:text-zinc-100">
                  {purgeModalTarget === "patients"
                    ? "Apagar Todos os Pacientes"
                    : "Apagar Todo o Histórico de Cargas"}
                </h3>
                <span className="text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                  Ação Irreversível • Perfil ADMIN
                </span>
              </div>
            </div>

            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {purgeModalTarget === "patients"
                ? "Esta ação excluirá permanentemente todos os pacientes de todas as unidades de saúde, juntamente com seus históricos clínicos, aferições, atendimentos, ações e observações."
                : "Esta ação excluirá permanentemente todos os registros do histórico de cargas e importações do e-SUS APS de todas as unidades de saúde."}
            </p>

            {purgeError && (
              <div className="rounded-lg bg-red-50 p-3 text-xs font-semibold text-red-800 dark:bg-red-950/40 dark:text-red-300">
                {purgeError}
              </div>
            )}

            <form onSubmit={handleConfirmPurge} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Para confirmar, digite{" "}
                  <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono font-extrabold text-red-700 dark:bg-zinc-800 dark:text-red-300">
                    {purgeModalTarget === "patients" ? "APAGAR PACIENTES" : "APAGAR CARGAS"}
                  </code>
                  :
                </label>
                <input
                  type="text"
                  value={purgeConfirmText}
                  onChange={(e) => setPurgeConfirmText(e.target.value)}
                  placeholder={purgeModalTarget === "patients" ? "APAGAR PACIENTES" : "APAGAR CARGAS"}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 font-mono font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  autoFocus
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPurgeModalTarget(null)}
                  disabled={isPurgingData}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={
                    isPurgingData ||
                    purgeConfirmText.trim().toUpperCase() !==
                    (purgeModalTarget === "patients" ? "APAGAR PACIENTES" : "APAGAR CARGAS")
                  }
                  className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-1.5 font-bold text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                >
                  {isPurgingData ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  <span>Confirmar Exclusão Definitiva</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
