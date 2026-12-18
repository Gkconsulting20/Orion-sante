import { useQueryClient } from "@tanstack/react-query";
import {
  useGetWorkspace,
  useGetPlatformMe,
  useGetPlatformTrialStatus,
  useStartPlatformTrial,
  getGetWorkspaceQueryKey,
  getGetPlatformMeQueryKey,
  getGetPlatformTrialStatusQueryKey,
  getGetPlatformDashboardQueryKey,
  getGetPlatformClientsQueryKey,
  getGetPlatformSalespeopleQueryKey,
  getGetPlatformPlansQueryKey,
  getGetPlatformSubscriptionsQueryKey,
  getGetPlatformSalesQueryKey,
  getGetPlatformActivityReportsQueryKey,
} from "@workspace/api-client-react";

export { useGetPlatformMe as usePlatformMe };
export { useStartPlatformTrial as useStartTrial };

const MAX_POLLS = 20;

export function useWorkspace() {
  return useGetWorkspace({
    query: {
      queryKey: getGetWorkspaceQueryKey(),
      staleTime: 15_000,
      retry: 1,
      refetchInterval: (q) => (q.state.dataUpdateCount < MAX_POLLS ? 60_000 : false),
    },
  });
}

/**
 * État de l'essai gratuit de la clinique connectée. N'est plus appelé au
 * chargement (l'état arrive dans /workspace) : repli uniquement quand
 * /workspace échoue (essai expiré → 403). En mode démo (anonyme), la
 * requête est désactivée et rien ne s'affiche.
 */
export function useTrialStatus(enabled: boolean) {
  return useGetPlatformTrialStatus({
    query: {
      queryKey: getGetPlatformTrialStatusQueryKey(),
      staleTime: 15_000,
      retry: 1,
      enabled,
    },
  });
}

/** Invalide l'état de l'essai (après son démarrage) : il arrive désormais dans /workspace. */
export function useRefreshTrial() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: getGetWorkspaceQueryKey() });
}

export function useRefresh() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: getGetWorkspaceQueryKey() }),
    ]);
}

/** Invalide toutes les requêtes de l'espace Commercialisation. */
export function useRefreshPlatform() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: getGetPlatformMeQueryKey() }),
      qc.invalidateQueries({ queryKey: getGetPlatformDashboardQueryKey() }),
      qc.invalidateQueries({ queryKey: getGetPlatformClientsQueryKey() }),
      qc.invalidateQueries({ queryKey: getGetPlatformSalespeopleQueryKey() }),
      qc.invalidateQueries({ queryKey: getGetPlatformPlansQueryKey() }),
      qc.invalidateQueries({ queryKey: getGetPlatformSubscriptionsQueryKey() }),
      qc.invalidateQueries({ queryKey: getGetPlatformSalesQueryKey() }),
      qc.invalidateQueries({ queryKey: getGetPlatformActivityReportsQueryKey() }),
    ]);
}
