import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { billingApi } from '../api/billing.api';
import { useAuth } from '../context/AuthContext';
import type { CreditPackId, QuotaOverrideInput } from '../types/api';

export const billingQueryKeys = {
  all: ['billing'] as const,
  summary: () => ['billing', 'summary'] as const,
  checkoutSession: (sessionId: string) => ['billing', 'checkout', sessionId] as const,
  webhooks: (page: number, limit: number) => ['billing', 'webhooks', page, limit] as const,
  transactions: (page: number, limit: number) =>
    ['billing', 'transactions', page, limit] as const,
};

export function useBillingSummary(enabled: boolean) {
  return useQuery({
    queryKey: billingQueryKeys.summary(),
    queryFn: () => billingApi.getSummary(),
    enabled,
  });
}

export function useCheckoutSessionStatus(sessionId: string | null) {
  return useQuery({
    queryKey: sessionId
      ? billingQueryKeys.checkoutSession(sessionId)
      : ['billing', 'checkout', 'none'],
    queryFn: () => {
      if (!sessionId) {
        throw new Error('Checkout session ID is required');
      }
      return billingApi.getCheckoutSessionStatus(sessionId);
    },
    enabled: Boolean(sessionId),
    retry: false,
  });
}

export function useWebhookLogs(page: number, limit: number, enabled: boolean) {
  return useQuery({
    queryKey: billingQueryKeys.webhooks(page, limit),
    queryFn: () => billingApi.listWebhooks(page, limit),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useCreditTransactions(page: number, limit: number, enabled: boolean) {
  return useQuery({
    queryKey: billingQueryKeys.transactions(page, limit),
    queryFn: () => billingApi.listTransactions(page, limit),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useCreateCheckout() {
  return useMutation({
    mutationFn: (packId: CreditPackId) => billingApi.createCheckout(packId),
  });
}

export function useOverrideQuota() {
  const queryClient = useQueryClient();
  const { syncWorkspace } = useAuth();

  return useMutation({
    mutationFn: (input: QuotaOverrideInput) => billingApi.overrideQuota(input),
    onSuccess: async (updatedWorkspace) => {
      syncWorkspace(updatedWorkspace);
      await queryClient.invalidateQueries({ queryKey: billingQueryKeys.all });
    },
  });
}

