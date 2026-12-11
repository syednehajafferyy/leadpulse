import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth.api';
import { leadsApi } from '../api/leads.api';
import { useAuth } from '../context/AuthContext';
import type {
  BulkAuditInput,
  CreateLeadInput,
  CreateWorkspaceUserInput,
  ListLeadsParams,
  SendAuditEmailInput,
  UpdateLeadInput,
} from '../types/api';

export const leadsQueryKeys = {
  all: ['leads'] as const,
  list: (params: ListLeadsParams) => ['leads', 'list', params] as const,
  detail: (leadId: string) => ['leads', 'detail', leadId] as const,
  stats: () => ['leads', 'stats'] as const,
  users: () => ['workspace', 'users'] as const,
};

export function useLeadsList(params: ListLeadsParams) {
  return useQuery({
    queryKey: leadsQueryKeys.list(params),
    queryFn: () => leadsApi.listLeads(params),
    placeholderData: (previousData) => previousData,
  });
}

export function useLeadDetail(leadId: string | null) {
  return useQuery({
    queryKey: leadId ? leadsQueryKeys.detail(leadId) : ['leads', 'detail', 'none'],
    queryFn: () => {
      if (!leadId) {
        throw new Error('Lead ID is required');
      }
      return leadsApi.getLeadById(leadId);
    },
    enabled: Boolean(leadId),
  });
}

export function useWorkspaceUsers(enabled: boolean) {
  return useQuery({
    queryKey: leadsQueryKeys.users(),
    queryFn: () => authApi.listUsers(),
    enabled,
    staleTime: 60_000,
  });
}

export function useCreateWorkspaceUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWorkspaceUserInput) => authApi.createUser(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: leadsQueryKeys.users() });
    },
  });
}

export function useCreateLead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateLeadInput) => leadsApi.createLead(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: leadsQueryKeys.all });
    },
  });
}

export function useUpdateLead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { readonly leadId: string; readonly input: UpdateLeadInput }) =>
      leadsApi.updateLead(params.leadId, params.input),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: leadsQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: leadsQueryKeys.detail(variables.leadId) }),
      ]);
    },
  });
}

export function useDeleteLead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (leadId: string) => leadsApi.deleteLead(leadId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: leadsQueryKeys.all });
    },
  });
}

export function useRunSingleAudit() {
  const queryClient = useQueryClient();
  const { updateCredits } = useAuth();

  return useMutation({
    mutationFn: (params: { readonly leadId: string; readonly forceRefresh?: boolean }) =>
      leadsApi.runSingleAudit(params.leadId, { forceRefresh: params.forceRefresh }),
    onSuccess: async (result) => {
      updateCredits(result.remainingCredits);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: leadsQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: leadsQueryKeys.detail(result.leadId) }),
        queryClient.invalidateQueries({ queryKey: ['billing'] }),
      ]);
    },
  });
}

export function useRunBulkAudit() {
  const queryClient = useQueryClient();
  const { refreshProfile } = useAuth();

  return useMutation({
    mutationFn: (input: BulkAuditInput) => leadsApi.runBulkAudit(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: leadsQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['billing'] }),
        refreshProfile().catch(() => undefined),
      ]);
    },
  });
}

export function useSendAuditEmail() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: { readonly leadId: string; readonly input?: SendAuditEmailInput }) =>
      leadsApi.sendAuditEmail(params.leadId, params.input),
    onSuccess: async (_result, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: leadsQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: leadsQueryKeys.detail(variables.leadId) }),
      ]);
    },
  });
}

