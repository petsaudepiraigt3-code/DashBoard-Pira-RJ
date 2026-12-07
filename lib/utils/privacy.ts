import { Patient } from "@/types/dcnt";

const FEMALE_FIRST_NAMES = [
  "Ana Clara",
  "Beatriz",
  "Camila",
  "Daniela",
  "Elaine",
  "Fernanda",
  "Gabriela",
  "Helena",
  "Isabela",
  "Juliana",
  "Karina",
  "Larissa",
  "Mariana",
  "Natália",
  "Patrícia",
  "Renata",
  "Sabrina",
  "Tatiana",
  "Vanessa",
  "Luciana",
  "Cláudia",
  "Márcia",
  "Simone",
  "Rosana",
  "Lúcia",
  "Sônia",
  "Tereza",
  "Aparecida",
  "Vera Lúcia",
  "Regina",
];

const MALE_FIRST_NAMES = [
  "Adriano",
  "Bruno",
  "Carlos Eduardo",
  "Diego",
  "Eduardo",
  "Fábio",
  "Gustavo",
  "Henrique",
  "Igor",
  "João Paulo",
  "Leandro",
  "Marcelo",
  "Nélson",
  "Paulo Roberto",
  "Rafael",
  "Rodrigo",
  "Sérgio",
  "Thiago",
  "Vinícius",
  "Antônio",
  "José Carlos",
  "Luiz Fernando",
  "Marcos",
  "Ricardo",
  "Roberto",
  "Sebastião",
  "Geraldo",
  "Francisco",
  "Valdir",
  "Cláudio",
];

const MIDDLE_SURNAMES = [
  "Almeida",
  "Barbosa",
  "Cardoso",
  "Costa",
  "Dias",
  "Ferreira",
  "Gomes",
  "Lima",
  "Martins",
  "Mendes",
  "Moreira",
  "Nunes",
  "Oliveira",
  "Pereira",
  "Ribeiro",
  "Rocha",
  "Santana",
  "Silva",
  "Souza",
  "Teixeira",
];

const LAST_SURNAMES = [
  "Andrade",
  "Araújo",
  "Batista",
  "Campos",
  "Carvalho",
  "Castro",
  "Correia",
  "Duarte",
  "Freitas",
  "Machado",
  "Monteiro",
  "Moura",
  "Nascimento",
  "Nogueira",
  "Pinto",
  "Ramos",
  "Reis",
  "Rodrigues",
  "Santos",
  "Vieira",
];

/**
 * Hash determinístico simples (FNV-1a 32-bit) para garantir que o mesmo paciente
 * receba sempre o mesmo nome e CPF fictícios em todas as telas da sessão visitante.
 */
function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function generateSyntheticCpf(seed: string): string {
  const h1 = hashString(`cpf1:${seed}`);
  const h2 = hashString(`cpf2:${seed}`);
  const digits: number[] = [];

  for (let i = 0; i < 9; i++) {
    const source = i < 5 ? h1 : h2;
    digits.push((Math.floor(source / Math.pow(10, i % 5)) + i * 3) % 10);
  }
  // Evitar sequência repetida (ex: 111.111.111-11)
  if (digits.every((d) => d === digits[0])) {
    digits[8] = (digits[8] + 1) % 10;
  }

  let sum1 = 0;
  for (let i = 0; i < 9; i++) sum1 += digits[i] * (10 - i);
  const mod1 = (sum1 * 10) % 11;
  const d1 = mod1 === 10 ? 0 : mod1;

  let sum2 = 0;
  for (let i = 0; i < 9; i++) sum2 += digits[i] * (11 - i);
  sum2 += d1 * 2;
  const mod2 = (sum2 * 10) % 11;
  const d2 = mod2 === 10 ? 0 : mod2;

  const full = [...digits, d1, d2].join("");
  return `${full.slice(0, 3)}.${full.slice(3, 6)}.${full.slice(6, 9)}-${full.slice(9, 11)}`;
}

function generateSyntheticCns(seed: string): string {
  const h1 = hashString(`cns1:${seed}`);
  const h2 = hashString(`cns2:${seed}`);
  const p1 = String(700 + (h1 % 100)).padStart(3, "0");
  const p2 = String((h1 >>> 3) % 10000).padStart(4, "0");
  const p3 = String(h2 % 10000).padStart(4, "0");
  const p4 = String((h2 >>> 4) % 10000).padStart(4, "0");
  return `${p1} ${p2} ${p3} ${p4}`;
}

function generateSyntheticName(seed: string, sex: "Masculino" | "Feminino"): string {
  const h1 = hashString(`name1:${seed}`);
  const h2 = hashString(`name2:${seed}`);
  const h3 = hashString(`name3:${seed}`);

  const firstPool = sex === "Masculino" ? MALE_FIRST_NAMES : FEMALE_FIRST_NAMES;
  const first = firstPool[h1 % firstPool.length];
  const middle = MIDDLE_SURNAMES[h2 % MIDDLE_SURNAMES.length];
  let last = LAST_SURNAMES[h3 % LAST_SURNAMES.length];
  if (last === middle) {
    last = LAST_SURNAMES[(h3 + 1) % LAST_SURNAMES.length];
  }
  return `${first} ${middle} ${last}`;
}

/**
 * Substitui dados pessoais identificáveis (nome, CPF, CNS, telefones e endereço)
 * por dados fictícios determinísticos para proteção de privacidade (LGPD) no perfil VISITANTE.
 * Todos os dados clínicos, métricas, microáreas e indicadores permanecem preservados.
 */
export function anonymizePatientForVisitor(patient: Patient): Patient {
  const seed = patient.id || `${patient.microarea}-${patient.age}-${patient.sex}`;
  const fakeName = generateSyntheticName(seed, patient.sex);
  const fakeCpf =
    patient.cpf && patient.cpf !== "Sem CPF" ? generateSyntheticCpf(seed) : "Sem CPF";
  const fakeCns =
    patient.cns && patient.cns !== "Sem CNS" ? generateSyntheticCns(seed) : "Sem CNS";

  return {
    ...patient,
    name: fakeName,
    cpf: fakeCpf,
    cns: fakeCns,
    phone: "(24) 99000-0000",
    phoneCell: undefined,
    phoneHome: undefined,
    phoneContact: undefined,
    street: patient.street ? "Endereço protegido (Modo Visitante)" : undefined,
    number: undefined,
    complement: undefined,
    zipCode: undefined,
  };
}
