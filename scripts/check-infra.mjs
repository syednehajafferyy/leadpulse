import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function loadSimpleEnv(filePath) {
  const values = {};
  if (!fs.existsSync(filePath)) {
    return values;
  }
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    values[key] = val;
  }
  return values;
}

function parseHostPort(urlString, fallbackHost, fallbackPort) {
  if (!urlString) {
    return { host: fallbackHost, port: fallbackPort };
  }
  try {
    const parsed = new URL(urlString);
    return {
      host: parsed.hostname || fallbackHost,
      port: parsed.port ? Number(parsed.port) : fallbackPort,
    };
  } catch {
    return { host: fallbackHost, port: fallbackPort };
  }
}

function checkTcp(host, port, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;

    const finish = (ok, detail) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, detail });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true, 'TCP connection accepted'));
    socket.once('timeout', () => finish(false, `Timed out after ${timeoutMs}ms`));
    socket.once('error', (err) => finish(false, err.code || err.message));
  });
}

function checkRedisPing(host, port, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    let buffer = '';

    const finish = (ok, detail) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, detail });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      socket.write('*1\r\n$4\r\nPING\r\n');
    });
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (buffer.includes('+PONG')) {
        finish(true, 'Redis responded +PONG');
      } else if (buffer.includes('-NOAUTH')) {
        finish(true, 'Redis reachable (AUTH required)');
      } else if (buffer.length > 64) {
        finish(false, `Unexpected response: ${buffer.slice(0, 32).trim()}`);
      }
    });
    socket.once('timeout', () => finish(false, `Timed out after ${timeoutMs}ms`));
    socket.once('error', (err) => finish(false, err.code || err.message));
  });
}

async function main() {
  const envFile = path.join(rootDir, 'backend', '.env');
  const envMap = loadSimpleEnv(envFile);

  const pgTarget = parseHostPort(
    process.env.DATABASE_URL || envMap.DATABASE_URL,
    '127.0.0.1',
    5432,
  );
  const redisTarget = parseHostPort(
    process.env.REDIS_URL || envMap.REDIS_URL,
    '127.0.0.1',
    6379,
  );

  console.log('LeadPulse Local Infrastructure Check (Native Windows — No Docker)');
  console.log('-----------------------------------------------------------------');
  console.log(`Env source : ${fs.existsSync(envFile) ? 'backend/.env (credentials masked)' : 'defaults (backend/.env not created yet)'}`);

  const pgResult = await checkTcp(pgTarget.host, pgTarget.port);
  const redisResult = await checkRedisPing(redisTarget.host, redisTarget.port);

  console.log(
    `PostgreSQL : ${pgResult.ok ? 'OK  ' : 'FAIL'} (${pgTarget.host}:${pgTarget.port}) — ${pgResult.detail}`,
  );
  console.log(
    `Redis      : ${redisResult.ok ? 'OK  ' : 'FAIL'} (${redisTarget.host}:${redisTarget.port}) — ${redisResult.detail}`,
  );

  if (!pgResult.ok) {
    console.log('\n[PostgreSQL Remediation (Windows PowerShell)]');
    console.log('  Get-Service -Name "*postgres*"');
    console.log('  Start-Service -Name "postgresql-x64-17"');
  }

  if (!redisResult.ok) {
    console.log('\n[Redis Remediation (Windows PowerShell — No Docker)]');
    console.log('  Option 1 (Recommended — Native Windows Redis-compatible service via winget):');
    console.log('    winget install --id Memurai.MemuraiDeveloper -e');
    console.log('    Get-Service -Name "Memurai"');
    console.log('  Option 2 (WSL2 Ubuntu redis-server):');
    console.log('    wsl --install -d Ubuntu');
    console.log('    wsl -d Ubuntu -- sudo apt update && sudo apt install -y redis-server && sudo service redis-server start');
  }

  if (!pgResult.ok || !redisResult.ok) {
    process.exitCode = 1;
  }
}

main();

