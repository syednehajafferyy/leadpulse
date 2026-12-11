import type {
  ApiSuccessEnvelope,
  AuthMeDto,
  AuthSessionDto,
  CreateWorkspaceUserInput,
  LoginInput,
  PublicUserDto,
  RegisterInput,
} from '../types/api';
import { apiClient, type LeadPulseApiClient } from './client';

export function createAuthApi(client: LeadPulseApiClient = apiClient) {
  return {
    async register(input: RegisterInput): Promise<AuthSessionDto> {
      const response = await client.http.post<ApiSuccessEnvelope<AuthSessionDto>>(
        '/auth/register',
        input,
      );
      client.setAccessToken(response.data.data.accessToken);
      return response.data.data;
    },

    async login(input: LoginInput): Promise<AuthSessionDto> {
      const response = await client.http.post<ApiSuccessEnvelope<AuthSessionDto>>(
        '/auth/login',
        input,
      );
      client.setAccessToken(response.data.data.accessToken);
      return response.data.data;
    },

    async refresh(): Promise<AuthSessionDto> {
      return client.refreshSession();
    },

    async logout(): Promise<void> {
      try {
        await client.http.post<ApiSuccessEnvelope<{ readonly loggedOut: true }>>('/auth/logout');
      } finally {
        client.clearAccessToken();
      }
    },

    async getMe(): Promise<AuthMeDto> {
      const response = await client.http.get<ApiSuccessEnvelope<AuthMeDto>>('/auth/me');
      return response.data.data;
    },

    async listUsers(): Promise<ReadonlyArray<PublicUserDto>> {
      const response = await client.http.get<ApiSuccessEnvelope<ReadonlyArray<PublicUserDto>>>(
        '/users',
      );
      return response.data.data;
    },

    async createUser(input: CreateWorkspaceUserInput): Promise<PublicUserDto> {
      const response = await client.http.post<ApiSuccessEnvelope<PublicUserDto>>('/users', input);
      return response.data.data;
    },
  };
}

export const authApi = createAuthApi();

