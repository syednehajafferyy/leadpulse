import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/utils/logger';

describe('Structured Pino logger with secret redaction', () => {
  it('redacts passwords, tokens, authorization headers, and cookies in JSON logs', () => {
    const outputChunks: string[] = [];
    const stream = new PassThrough();
    stream.on('data', (chunk: Buffer) => {
      outputChunks.push(chunk.toString('utf8'));
    });

    const testLogger = createLogger({ level: 'info', destination: stream });

    testLogger.info(
      {
        requestId: 'req-log-test-1234',
        password: 'PlaintextPassword!1',
        passwordHash: '$2a$12$secretHashValue',
        accessToken: 'eyJhbGciOiJIUzI1NiJ9.access',
        refreshToken: 'eyJhbGciOiJIUzI1NiJ9.refresh',
        req: {
          headers: {
            authorization: 'Bearer super-secret-jwt',
            cookie: 'lp_refresh_token=super-secret-cookie',
            host: 'localhost:4000',
          },
        },
        res: {
          headers: {
            'set-cookie': 'lp_refresh_token=rotated-secret; HttpOnly',
          },
        },
        nested: {
          token: 'nested-secret-token',
          smtpPass: 'smtp-secret-pass',
        },
      },
      'Sensitive test log entry',
    );

    const rawOutput = outputChunks.join('');
    expect(rawOutput).not.toContain('PlaintextPassword!1');
    expect(rawOutput).not.toContain('$2a$12$secretHashValue');
    expect(rawOutput).not.toContain('super-secret-jwt');
    expect(rawOutput).not.toContain('super-secret-cookie');
    expect(rawOutput).not.toContain('rotated-secret');
    expect(rawOutput).not.toContain('nested-secret-token');
    expect(rawOutput).not.toContain('smtp-secret-pass');

    const parsed = JSON.parse(rawOutput.trim()) as {
      requestId: string;
      password: string;
      passwordHash: string;
      accessToken: string;
      refreshToken: string;
      req: { headers: { authorization: string; cookie: string; host: string } };
      res: { headers: { 'set-cookie': string } };
      nested: { token: string; smtpPass: string };
    };

    expect(parsed.requestId).toBe('req-log-test-1234');
    expect(parsed.password).toBe('[REDACTED]');
    expect(parsed.passwordHash).toBe('[REDACTED]');
    expect(parsed.accessToken).toBe('[REDACTED]');
    expect(parsed.refreshToken).toBe('[REDACTED]');
    expect(parsed.req.headers.authorization).toBe('[REDACTED]');
    expect(parsed.req.headers.cookie).toBe('[REDACTED]');
    expect(parsed.req.headers.host).toBe('localhost:4000');
    expect(parsed.res.headers['set-cookie']).toBe('[REDACTED]');
    expect(parsed.nested.token).toBe('[REDACTED]');
    expect(parsed.nested.smtpPass).toBe('[REDACTED]');
  });
});

