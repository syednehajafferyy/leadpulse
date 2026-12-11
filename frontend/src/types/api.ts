export type UserRole = 'ADMIN' | 'MANAGER' | 'AGENT';
export type PlanTier = 'STARTER' | 'PRO' | 'ENTERPRISE';
export type LeadStatus = 'NEW' | 'AUDITED' | 'CONTACTED' | 'CONVERTED';
export type LeadSortField = 'createdAt' | 'updatedAt' | 'score' | 'companyName' | 'status';
export type SortOrder = 'asc' | 'desc';
export type CreditPackId = 'STARTER_50' | 'GROWTH_200' | 'AGENCY_500';
export type WebhookEventStatus = 'PENDING' | 'PROCESSED' | 'FAILED' | 'IGNORED';
export type CreditTransactionReason =
  | 'STARTER_GRANT'
  | 'AUDIT_EXECUTION'
  | 'AUDIT_REFUND'
  | 'STRIPE_TOPUP'
  | 'ADMIN_OVERRIDE';

export interface ApiErrorDetail {
  readonly path?: string;
  readonly message: string;
}

export interface ApiErrorEnvelope {
  readonly success: false;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: ReadonlyArray<ApiErrorDetail>;
  };
  readonly requestId: string;
}

export interface ApiSuccessEnvelope<T> {
  readonly success: true;
  readonly data: T;
  readonly requestId?: string;
}

export interface PaginationMeta {
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly totalPages: number;
}

export interface ApiPaginatedEnvelope<T> {
  readonly success: true;
  readonly data: ReadonlyArray<T>;
  readonly meta: PaginationMeta;
}

export interface WorkspaceDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly auditCredits: number;
  readonly planTier: PlanTier;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PublicUserDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AuthSessionDto {
  readonly accessToken: string;
  readonly expiresInSeconds: number;
  readonly user: PublicUserDto;
  readonly workspace: WorkspaceDto;
}

export interface AuthMeDto {
  readonly user: PublicUserDto;
  readonly workspace: WorkspaceDto;
}

export interface RegisterInput {
  readonly name: string;
  readonly email: string;
  readonly password: string;
  readonly workspaceName?: string;
}

export interface LoginInput {
  readonly email: string;
  readonly password: string;
}

export interface CreateWorkspaceUserInput {
  readonly name: string;
  readonly email: string;
  readonly password: string;
  readonly role: UserRole;
}

export interface AuditReportSummaryDto {
  readonly id: string;
  readonly leadId: string;
  readonly performanceScore: number;
  readonly seoScore: number;
  readonly sslValid: boolean;
  readonly httpStatus: number | null;
  readonly responseTimeMs: number;
  readonly fromCache: boolean;
  readonly rawPayload: Record<string, unknown> | null;
  readonly executedAt: string;
}

export interface LeadDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly companyName: string;
  readonly domain: string;
  readonly contactEmail: string;
  readonly status: LeadStatus;
  readonly score: number;
  readonly assignedToId: string | null;
  readonly createdById: string;
  readonly assignedTo: PublicUserDto | null;
  readonly latestAudit: AuditReportSummaryDto | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LeadDetailDto extends LeadDto {
  readonly auditReports: ReadonlyArray<AuditReportSummaryDto>;
}

export interface ListLeadsParams {
  readonly page?: number;
  readonly limit?: number;
  readonly status?: LeadStatus;
  readonly minScore?: number;
  readonly search?: string;
  readonly assignedToId?: string;
  readonly sortBy?: LeadSortField;
  readonly sortOrder?: SortOrder;
}

export interface CreateLeadInput {
  readonly companyName: string;
  readonly domain: string;
  readonly contactEmail: string;
  readonly assignedToId?: string | null;
}

export interface UpdateLeadInput {
  readonly companyName?: string;
  readonly domain?: string;
  readonly contactEmail?: string;
  readonly status?: LeadStatus;
  readonly score?: number;
  readonly assignedToId?: string | null;
}

export interface AuditExecutionResultDto {
  readonly leadId: string;
  readonly domain: string;
  readonly opportunityScore: number;
  readonly status: 'AUDITED';
  readonly fromCache: boolean;
  readonly creditCharged: number;
  readonly remainingCredits: number;
  readonly durationMs: number;
  readonly report: AuditReportSummaryDto;
}

export interface BulkAuditItemResultDto {
  readonly leadId: string;
  readonly success: boolean;
  readonly data?: AuditExecutionResultDto;
  readonly error?: {
    readonly statusCode: number;
    readonly code: string;
    readonly message: string;
  };
}

export interface BulkAuditSummaryDto {
  readonly total: number;
  readonly succeeded: number;
  readonly failed: number;
  readonly results: ReadonlyArray<BulkAuditItemResultDto>;
}

export interface BulkAuditInput {
  readonly leadIds: ReadonlyArray<string>;
  readonly forceRefresh?: boolean;
}

export interface SendAuditEmailInput {
  readonly recipientEmail?: string;
  readonly customMessage?: string;
}

export interface SendAuditEmailResultDto {
  readonly lead: LeadDto;
  readonly recipientEmail: string;
  readonly subject: string;
  readonly messageId: string;
  readonly previewUrl: string | null;
}

export interface CreditPackDefinitionDto {
  readonly id: CreditPackId;
  readonly name: string;
  readonly description: string;
  readonly credits: number;
  readonly amountCents: number;
  readonly currency: 'usd';
  readonly planTier: PlanTier;
}

export interface BillingSummaryDto {
  readonly workspace: WorkspaceDto;
  readonly stripeConfigured: boolean;
  readonly creditPacks: ReadonlyArray<CreditPackDefinitionDto>;
}

export interface CheckoutInitDto {
  readonly sessionId: string;
  readonly checkoutUrl: string;
  readonly pack: CreditPackDefinitionDto;
}

export interface CheckoutStatusDto {
  readonly sessionId: string;
  readonly status: string | null;
  readonly paymentStatus: string;
  readonly amountTotal: number | null;
  readonly currency: string | null;
  readonly packId: string | null;
  readonly note: string;
}

export interface WebhookEventDto {
  readonly id: string;
  readonly workspaceId: string | null;
  readonly provider: string;
  readonly externalEventId: string;
  readonly eventType: string;
  readonly amount: number;
  readonly currency: string;
  readonly creditsAdded: number;
  readonly status: WebhookEventStatus;
  readonly processedAt: string;
}

export interface CreditTransactionDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly userId: string | null;
  readonly delta: number;
  readonly reason: CreditTransactionReason;
  readonly referenceId: string | null;
  readonly createdAt: string;
}

export interface QuotaOverrideInput {
  readonly auditCredits: number;
  readonly planTier?: PlanTier;
  readonly reasonNote?: string;
}

