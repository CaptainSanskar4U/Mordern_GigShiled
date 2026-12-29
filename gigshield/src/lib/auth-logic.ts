export interface AuthActor {
  userId: string;
}

export interface OwnedResource {
  id: string;
  ownerId: string;
}

/**
 * Row-level ownership check.
 * Each email workspace can strictly read, edit, or delete ONLY its own cases and evidence.
 */
export function canAccessCaseResource(
  actor: AuthActor | null | undefined,
  resource: OwnedResource
): boolean {
  if (!actor || !actor.userId) return false;
  return actor.userId === resource.ownerId;
}
