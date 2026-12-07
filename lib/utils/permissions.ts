/**
 * Utilitários de controle de acesso e permissões baseadas em papel (RBAC).
 */

export function isVisitorRole(role?: string | null): boolean {
  return String(role || "").trim().toUpperCase() === "VISITANTE";
}

/**
 * Verifica se o papel informado possui visão de gestão da unidade (Gerente ou Visitante em modo leitura).
 */
export function hasManagerViewAccess(role?: string | null): boolean {
  const normalized = String(role || "").trim().toUpperCase();
  return normalized === "ADMIN" || normalized === "GERENTE" || normalized === "VISITANTE";
}

/**
 * Verifica se o papel pode modificar/adicionar dados operacionais ou administrativos no sistema.
 * O perfil VISITANTE é estritamente somente leitura.
 */
export function canWriteData(role?: string | null): boolean {
  if (!role) return false;
  return !isVisitorRole(role);
}

/**
 * Verifica se o papel informado possui permissão para visualizar e acessar o painel de Indicadores.
 * Regra: O papel ACS não utiliza a aba de indicadores; demais papéis (Gerente, Visitante, Administrador) sim.
 */
export function canAccessIndicadores(role?: string | null): boolean {
  if (!role) return false;
  return role.toUpperCase() !== "ACS";
}

/**
 * Verifica se um link de navegação da barra lateral deve ser exibido para o papel informado.
 */
export function isNavItemVisibleForRole(itemHref: string, role?: string | null): boolean {
  const normalizedRole = role?.toUpperCase();
  if (normalizedRole === "ACS") {
    if (itemHref === "/configuracoes" || itemHref === "/indicadores") {
      return false;
    }
  }
  return true;
}

