import type {
  ApiPaginatedEnvelope,
  ApiSuccessEnvelope,
  BillingSummaryDto,
  CheckoutInitDto,
  CheckoutStatusDto,
  CreditPackId,
  CreditTransactionDto,
  QuotaOverrideInput,
  WebhookEventDto,
  WorkspaceDto,
} from '../types/api';
import { apiClient, type LeadPulseApiClient } from './client';

export function createBillingApi(client: LeadPulseApiClient = apiClient) {
  return {
    async getSummary(): Promise<BillingSummaryDto> {
      const response = await client.http.get<ApiSuccessEnvelope<BillingSummaryDto>>(
        '/billing/summary',
      );
      return response.data.data;
    },

    async createCheckout(packId: CreditPackId): Promise<CheckoutInitDto> {
      const response = await client.http.post<ApiSuccessEnvelope<CheckoutInitDto>>(
        '/billing/checkout',
        { packId },
      );
      return response.data.data;
    },

    async getCheckoutSessionStatus(sessionId: string): Promise<CheckoutStatusDto> {
      const response = await client.http.get<ApiSuccessEnvelope<CheckoutStatusDto>>(
        `/billing/checkout/${encodeURIComponent(sessionId)}`,
      );
      return response.data.data;
    },

    async listWebhooks(
      page = 1,
      limit = 20,
    ): Promise<ApiPaginatedEnvelope<WebhookEventDto>> {
      const response = await client.http.get<ApiPaginatedEnvelope<WebhookEventDto>>(
        '/billing/webhooks',
        { params: { page, limit } },
      );
      return response.data;
    },

    async listTransactions(
      page = 1,
      limit = 20,
    ): Promise<ApiPaginatedEnvelope<CreditTransactionDto>> {
      const response = await client.http.get<ApiPaginatedEnvelope<CreditTransactionDto>>(
        '/billing/transactions',
        { params: { page, limit } },
      );
      return response.data;
    },

    async overrideQuota(input: QuotaOverrideInput): Promise<WorkspaceDto> {
      const response = await client.http.patch<ApiSuccessEnvelope<WorkspaceDto>>(
        '/billing/quota',
        input,
      );
      return response.data.data;
    },
  };
}

export const billingApi = createBillingApi();

