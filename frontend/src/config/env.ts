function normalizeBaseUrl(raw: string | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return '/api/v1';
  }
  return trimmed.replace(/\/+$/, '');
}

function deriveApiDocsUrl(apiBaseUrl: string): string {
  if (apiBaseUrl.endsWith('/api/v1')) {
    return `${apiBaseUrl.slice(0, -3)}/docs`;
  }
  return '/api/docs';
}

const apiBaseUrl = normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL);

export const frontendEnv = {
  apiBaseUrl,
  apiDocsUrl: deriveApiDocsUrl(apiBaseUrl),
  isDev: import.meta.env.DEV,
} as const;

