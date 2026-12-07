export type UserRole = "Admin" | "Gerente" | "ACS" | "Visitante";

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  unit: string;
  microarea?: string;
}

export type PriorityLevel = "Alta" | "Média" | "Atenção" | "Acompanhado";

export type BoaPraticaCode = "A" | "B" | "C" | "D" | "E" | "F";

export interface BoaPraticaManualOverride {
  cumprida: boolean;
  data?: string; // YYYY-MM-DD
  observacao?: string;
  atualizadoPor?: string;
  atualizadoEm?: string;
}

export interface BoaPraticaItem {
  code: BoaPraticaCode;
  title: string;
  shortTitle: string;
  description: string;
  points?: number;
  maxMonths: number;
  applicable: boolean;
  fulfilled: boolean;
  status: "Em dia" | "Pendente" | "Não aplicável";
  lastDate?: string | null;
  detailText: string;
}

export interface PatientBoasPraticasSummary {
  isApplicable: boolean;
  items: BoaPraticaItem[];
  completedCount: number;
  pendingCount: number;
  totalApplicableCount: number;
  complianceRate: number; // 0 a 100 (% de práticas em dia)
  attentionLevel: PriorityLevel;
  attentionLabel: string;
  homeVisitsValidCount12m: number;
  earnedPoints?: number;
  totalPossiblePoints?: number;
  pendingPoints?: number;
}

export interface DcntBoasPraticasParameters {
  monthsA: number;
  monthsB: number;
  monthsC: number;
  monthsD: number;
  minVisitsD: number;
  minIntervalDaysD: number;
  monthsE: number;
  monthsF: number;
  applyEFOnlyToDiabetes?: boolean;
  highAttentionMinPending?: number; // padrão: 3 ou mais práticas pendentes
  mediumAttentionMinPending?: number; // padrão: 2 práticas pendentes
  pointsA?: number;
  pointsB?: number;
  pointsC?: number;
  pointsD?: number;
  pointsE?: number;
  pointsF?: number;
  highAttentionMaxPoints?: number;
  mediumAttentionMaxPoints?: number;
  lowAttentionMaxPoints?: number;
}

export interface PAMeasurement {
  id: string;
  date: string;
  systolic: number;
  diastolic: number;
  location: string;
}

export interface WeightMeasurement {
  id: string;
  date: string;
  weight: number;
  height: number; // em metros
  imc: number;
}

export interface PatientTimelineEvent {
  id: string;
  date: string;
  type: "Aferição PA" | "Atendimento Médico" | "Visita ACS" | "Contato Telefônico" | "Busca Ativa";
  title: string;
  description: string;
  professional: string;
}

export interface PatientCargaSnapshot {
  id: string;
  importId: string;
  fileName: string;
  dataCarga: string; // ISO string do momento da importação
  dataReferencia?: string;
  tipoImportacao?: "COMPLETA" | "TESTE" | "MANUAL";
  usuarioUpload?: string;

  // Dados clínicos e territoriais capturados na carga
  pressaoSistolica?: number | null;
  pressaoDiastolica?: number | null;
  dataPA?: string | null;

  peso?: number | null;
  altura?: number | null;
  imc?: number | null;
  dataAntropometria?: string | null;

  dataUltimaVisitaACS?: string | null;
  diasSemVisitaACS?: number | null;
  mesesSemVisitaACS?: number | null;

  dataUltimoAtendimentoMedico?: string | null;
  dataUltimoAtendimentoEnfermagem?: string | null;
  dataUltimoAtendimentoOdontologico?: string | null;
  dataUltimaHemoglobinaGlicada?: string | null;
  dataUltimaAvaliacaoPes?: string | null;
  boasPraticasScore?: number | null;

  prioridade: PriorityLevel;
  motivosPrioridade?: string | null;

  microarea?: string | null;
  acsName?: string | null;

  // Comparativos calculados em relação à carga imediatamente anterior
  comparativo?: {
    statusPA?: "Melhorou" | "Piorou" | "Estável" | "Sem Dado Anterior" | "Novo Registro";
    deltaSistolica?: number; // ex: -10 (sistólica reduziu 10 mmHg) ou +12
    deltaDiastolica?: number; // ex: -5 ou +8
    statusPeso?: "Reduziu" | "Aumentou" | "Estável" | "Sem Dado Anterior";
    deltaPeso?: number; // ex: -1.5 (kg) ou +2.0
    deltaIMC?: number;
    statusVisita?: "Atualizada" | "Inalterada" | "Sem Registro";
    mudancaPrioridade?: {
      anterior: PriorityLevel;
      atual: PriorityLevel;
    };
  };
}

export interface Patient {
  id: string;
  name: string;
  cpf: string;
  cns: string;
  birthDate?: string;
  age: number;
  sex: "Masculino" | "Feminino";
  genderIdentity?: string;
  raceColor?: string;
  bolsaFamilia?: boolean;
  bolsaFamiliaValidity?: string;
  phone: string;
  phoneCell?: string;
  phoneHome?: string;
  phoneContact?: string;
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  unit: string;
  unidadeId?: string;
  unidadeNome?: string;
  microarea: string; // ex: "Microárea 01"
  microareaCodigo?: string;
  acsName: string;
  
  // Condições e Fatores de Risco
  isElderly: boolean; // age >= 60
  isChildUnder2?: boolean; // age <= 2 anos (Primeira Infância / Puericultura)
  hasHypertension: boolean;
  hasDiabetes: boolean;
  isObese: boolean;
  isOverweight: boolean;
  isSmoker: boolean;
  hasCardiovascularDisease: boolean;
  
  // Dados de acompanhamento
  lastPA?: PAMeasurement;
  lastWeight?: WeightMeasurement;
  lastVisitDate: string; // ISO date
  lastMedicalApptDate: string;
  lastNursingApptDate?: string;
  lastDentalApptDate?: string;
  daysSinceMedicalCare?: number | null;
  monthsSinceMedicalCare?: number | null;
  daysSinceNursingCare?: number | null;
  monthsSinceNursingCare?: number | null;
  daysSinceDentalCare?: number | null;
  monthsSinceDentalCare?: number | null;
  daysSinceHomeVisit?: number | null;
  monthsSinceHomeVisit?: number | null;

  // Boas Práticas (Diabetes e Hipertensão)
  lastHbA1cDate?: string;
  hbA1cStatus?: boolean;
  lastFootExamDate?: string;
  footExamStatus?: boolean;
  homeVisitsCount12m?: number;
  previousVisitDate?: string;
  boasPraticasManuais?: Partial<Record<BoaPraticaCode, BoaPraticaManualOverride>>;
  boasPraticas?: PatientBoasPraticasSummary;
  
  // Status de Busca Ativa
  priority: PriorityLevel;
  activeSearchReason?: string;
  activeSearchStatus: "Pendente" | "Em Contato" | "Agendado" | "Acompanhado";
  
  // Histórico
  paHistory: PAMeasurement[];
  weightHistory: WeightMeasurement[];
  timeline: PatientTimelineEvent[];
  historicoAcoes?: PatientActionRecord[];
  historicoCargas?: PatientCargaSnapshot[];

  // Observações da Gerência da Unidade (com histórico de edições visível ao ACS)
  observacaoGerenteAtual?: ManagerObservationRecord | null;
  observacoesGerente?: ManagerObservationRecord[];
  historicoObservacoesGerente?: ManagerObservationRevision[];
}

export type ManagerObservationCategory =
  | "Ausência em Visita"
  | "Orientação para ACS"
  | "Apoio à Tomada de Decisão"
  | "Dificuldade de Contato / Localização"
  | "Recusa ou Impossibilidade de Atendimento"
  | "Observação Geral";

export interface ManagerObservationRevision {
  id: string;
  observacaoId: string;
  patientId?: string;
  textoAnterior: string;
  textoNovo: string;
  categoriaAnterior?: string;
  categoriaNova?: string;
  autorId: string;
  autorNome: string;
  autorPerfil: "GERENTE" | "ADMIN" | string;
  dataRegistro: string; // ISO string
  tipoEvento: "CRIACAO" | "EDICAO";
}

export interface ManagerObservationRecord {
  id: string;
  patientId: string;
  unidadeId: string;
  texto: string;
  categoria: ManagerObservationCategory | string;
  autorId: string;
  autorNome: string;
  autorPerfil: "GERENTE" | "ADMIN" | string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
  editado: boolean;
  historicoEdicoes: ManagerObservationRevision[];
}

export type PatientActionType =
  | "Visita Domiciliar"
  | "Contato Telefônico"
  | "Tentativa Sem Sucesso"
  | "Encaminhamento para Consulta"
  | "Retorno Agendado"
  | "Atendimento/Comparecimento na UBS";

export interface PatientActionRecord {
  id: string;
  patientId: string;
  unidadeId: string;
  microarea: string;
  microareaCodigo?: string;
  acsId: string;
  acsNome: string;
  tipoAcao: PatientActionType;
  dataAcao: string;
  resultado: string;
  observacoes?: string;
  proximoRetorno?: string;
  createdAt: string;
}

export interface ActiveSearchRecord {
  id: string;
  patientId: string;
  patientName: string;
  date: string;
  action: PatientActionType;
  result: string;
  notes: string;
  nextReturnDate?: string;
  registeredBy: string;
}

export interface MicroareaStats {
  id: string;
  code: string; // ex: "01"
  acsName: string;
  population: number;
  elderlyCount: number;
  hypertensionCount: number;
  diabetesCount: number;
  obesityCount: number;
  alteredPACount: number;
  activeSearchCount: number;
  outdatedVisitCount: number;
}

export interface ImportHistoryItem {
  id: string;
  date: string;
  fileName: string;
  fileSize: string;
  userName: string;
  totalRows: number;
  newPatients: number;
  updatedPatients: number;
  errorsCount: number;
  status: "Concluído" | "Com Inconsistências" | "Erro";
}

export interface DcntParameters {
  monthsWithoutPA: number;
  monthsWithoutVisit: number;
  monthsWithoutMedicalCare?: number;
  elderlyAgeCutoff: number;
  childUnder2AgeCutoff?: number;
  childUnder2HighPriority?: boolean;
  obesityImcCutoff: number;
  overweightImcCutoff: number;
  systolicAlteradaCutoff?: number;
  diastolicAlteradaCutoff?: number;
  priorityWeights: {
    alteredPA: number;
    outdatedPA?: number;
    outdatedVisit: number;
    elderly: number;
    childUnder2?: number;
    obesity?: number;
    multipleConditions: number;
  };
  priorityCutoffs?: {
    high: number;
    medium: number;
    attention: number;
  };
  boasPraticas?: DcntBoasPraticasParameters;
}
