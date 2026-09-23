import { TEAM_INVITES_ENABLED, TEAM_MEMBERSHIP_ENABLED } from "@/lib/feature-flags";

export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";

const ROLE_RANK: Record<WorkspaceRole, number> = {
  owner: 4,
  admin: 3,
  editor: 2,
  viewer: 1,
};

const ASSIGNABLE_ROLES: WorkspaceRole[] = ["admin", "editor", "viewer"];

export function roleRank(role: string): number {
  return ROLE_RANK[role as WorkspaceRole] ?? 0;
}

/** Só o proprietário gere membros (papéis, remoção). */
export function canManageMembers(
  actorRole: string,
  isWorkspaceOwner = false,
): boolean {
  if (!TEAM_MEMBERSHIP_ENABLED) return false;
  return actorRole === "owner" || isWorkspaceOwner;
}

/** Só o proprietário envia convites. */
export function canInviteMembers(
  actorRole: string,
  isWorkspaceOwner = false,
): boolean {
  if (!TEAM_INVITES_ENABLED) return false;
  return actorRole === "owner" || isWorkspaceOwner;
}

/** Protege o proprietário real do workspace (`ownerId`), não qualquer membership "owner". */
export function isProtectedWorkspaceOwner(isWorkspaceOwnerMember: boolean): boolean {
  return isWorkspaceOwnerMember;
}

/**
 * Pode o ator alterar ou remover o membro alvo?
 * - Só o owner gere membros
 * - O owner do workspace não pode ser alterado/removido
 * - Só membros com cargo **inferior** ao do ator
 * - Não alterar o próprio acesso
 */
export function canModifyMember(
  actorRole: string,
  targetRole: string,
  actorUserId: string,
  targetUserId: string,
  isWorkspaceOwner = false,
  targetIsWorkspaceOwner = false,
): { ok: true } | { ok: false; error: string } {
  if (!canManageMembers(actorRole, isWorkspaceOwner)) {
    return { ok: false, error: "Only the owner can manage members." };
  }
  if (isProtectedWorkspaceOwner(targetIsWorkspaceOwner)) {
    return {
      ok: false,
      error: "You can’t change or remove the owner.",
    };
  }
  if (actorUserId === targetUserId) {
    return { ok: false, error: "You can’t change your own access." };
  }
  const effectiveActorRole = isWorkspaceOwner ? "owner" : actorRole;
  if (roleRank(targetRole) >= roleRank(effectiveActorRole)) {
    return {
      ok: false,
      error: "You can only manage members with a lower role than yours.",
    };
  }
  return { ok: true };
}

/** Papéis que o ator pode atribuir (nunca `owner`). */
export function assignableRoles(
  actorRole: string,
  isWorkspaceOwner = false,
): WorkspaceRole[] {
  if (!canManageMembers(actorRole, isWorkspaceOwner)) return [];
  const rank = roleRank(isWorkspaceOwner ? "owner" : actorRole);
  return ASSIGNABLE_ROLES.filter((r) => roleRank(r) < rank);
}

export function canAssignRole(
  actorRole: string,
  newRole: string,
  isWorkspaceOwner = false,
): { ok: true } | { ok: false; error: string } {
  if (!canManageMembers(actorRole, isWorkspaceOwner)) {
    return { ok: false, error: "Only the owner can change roles." };
  }
  if (newRole === "owner") {
    return { ok: false, error: "You can’t assign the owner role." };
  }
  if (!ASSIGNABLE_ROLES.includes(newRole as WorkspaceRole)) {
    return { ok: false, error: "Invalid role." };
  }
  const effectiveActorRole = isWorkspaceOwner ? "owner" : actorRole;
  if (roleRank(newRole) >= roleRank(effectiveActorRole)) {
    return {
      ok: false,
      error: "You can only assign roles lower than yours.",
    };
  }
  return { ok: true };
}
