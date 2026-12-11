import type {
  ApiPaginatedEnvelope,
  ApiSuccessEnvelope,
  AuditExecutionResultDto,
  BulkAuditInput,
  BulkAuditSummaryDto,
  CreateLeadInput,
  LeadDetailDto,
  LeadDto,
  ListLeadsParams,
  SendAuditEmailInput,
  SendAuditEmailResultDto,
  UpdateLeadInput,
} from '../types/api';
import { apiClient, type LeadPulseApiClient } from './client';

export function createLeadsApi(client: LeadPulseApiClient = apiClient) {
  return {
    async listLeads(params: ListLeadsParams = {}): Promise<ApiPaginatedEnvelope<LeadDto>> {
      const queryParams: Record<string, string | number> = {};
      if (params.page !== undefined) queryParams.page = params.page;
      if (params.limit !== undefined) queryParams.limit = params.limit;
      if (params.status) queryParams.status = params.status;
      if (params.minScore !== undefined) queryParams.minScore = params.minScore;
      if (params.search && params.search.trim().length > 0) {
        queryParams.search = params.search.trim();
      }
      if (params.assignedToId) queryParams.assignedToId = params.assignedToId;
      if (params.sortBy) queryParams.sortBy = params.sortBy;
      if (params.sortOrder) queryParams.sortOrder = params.sortOrder;

      const response = await client.http.get<ApiPaginatedEnvelope<LeadDto>>('/leads', {
        params: queryParams,
      });
      return response.data;
    },

    async getLeadById(leadId: string): Promise<LeadDetailDto> {
      const response = await client.http.get<ApiSuccessEnvelope<LeadDetailDto>>(
        `/leads/${encodeURIComponent(leadId)}`,
      );
      return response.data.data;
    },

    async createLead(input: CreateLeadInput): Promise<LeadDto> {
      const response = await client.http.post<ApiSuccessEnvelope<LeadDto>>('/leads', input);
      return response.data.data;
    },

    async updateLead(leadId: string, input: UpdateLeadInput): Promise<LeadDto> {
      const response = await client.http.patch<ApiSuccessEnvelope<LeadDto>>(
        `/leads/${encodeURIComponent(leadId)}`,
        input,
      );
      return response.data.data;
    },

    async deleteLead(leadId: string): Promise<void> {
      await client.http.delete(`/leads/${encodeURIComponent(leadId)}`);
    },

    async runSingleAudit(
      leadId: string,
      options: { readonly forceRefresh?: boolean } = {},
    ): Promise<AuditExecutionResultDto> {
      const response = await client.http.post<ApiSuccessEnvelope<AuditExecutionResultDto>>(
        `/leads/${encodeURIComponent(leadId)}/run-audit`,
        undefined,
        {
          params: options.forceRefresh ? { forceRefresh: true } : undefined,
          // Live Google PageSpeed Insights scans can take 20-45s (+1 bounded retry)
          timeout: 95_000,
        },
      );
      return response.data.data;
    },

    async runBulkAudit(input: BulkAuditInput): Promise<BulkAuditSummaryDto> {
      const response = await client.http.post<ApiSuccessEnvelope<BulkAuditSummaryDto>>(
        '/leads/bulk-audit',
        input,
        {
          timeout: 180_000,
        },
      );
      return response.data.data;
    },

    async sendAuditEmail(
      leadId: string,
      input: SendAuditEmailInput = {},
    ): Promise<SendAuditEmailResultDto> {
      const payload: Record<string, string> = {};
      if (input.recipientEmail && input.recipientEmail.trim().length > 0) {
        payload.recipientEmail = input.recipientEmail.trim();
      }
      if (input.customMessage && input.customMessage.trim().length > 0) {
        payload.customMessage = input.customMessage.trim();
      }

      const response = await client.http.post<ApiSuccessEnvelope<SendAuditEmailResultDto>>(
        `/leads/${encodeURIComponent(leadId)}/send-email`,
        payload,
      );
      return response.data.data;
    },
  };
}

export const leadsApi = createLeadsApi();

