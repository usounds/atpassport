#!/usr/bin/env node
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(frontendDir, "..", "..");
const stateDir = path.join(repoRoot, "ui-review", "e2e-review-server");
const logFile = path.join(stateDir, "server.log");
const pidFile = path.join(stateDir, "server.pid");
const stateFile = path.join(stateDir, "server.json");

const DEFAULT_PORT = 3001;
// Playwright uses 3111 and the production preview uses 3115.
const RESERVED_PORTS = new Set([3111, 3115]);
const BIND_HOST = "0.0.0.0";
const READY_HOST = "127.0.0.1";
const READY_PATH = "/robots.txt";
const READY_TIMEOUT_MS = Number(process.env.E2E_REVIEW_READY_TIMEOUT_MS || 180_000);
const SHARE_TOKEN = "e2e-review-share-token";
const PS_BIN = "/bin/ps";

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);

function printUsage() {
  console.log(`Usage: node scripts/e2e-review-server.mjs [--stop | --status | --port <port>]

Starts an E2E_TEST=true Next.js dev server in the background for populated UI review.
  --stop       Stop the server started by this script.
  --status     Print the status of the recorded server.
  --port <n>   Port to use (default: 3001 or E2E_REVIEW_PORT). Reserved ports 3111/3115 are rejected.
`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function writeState(state) {
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(pidFile, `${state.pid}\n`);
  fs.writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`);
}

function readState() {
  try {
    const raw = fs.readFileSync(stateFile, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function removeStateFiles() {
  fs.rmSync(pidFile, { force: true });
  fs.rmSync(stateFile, { force: true });
}

function readPidFile() {
  try {
    const pid = Number(fs.readFileSync(pidFile, "utf8").trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error && error.code === "EPERM";
  }
}

function getProcessCommand(pid) {
  try {
    return execFileSync(PS_BIN, ["-p", String(pid), "-o", "command="], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

function isValidPort(port) {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function commandUsesPort(command, port) {
  const portPattern = /(?:^|\s)(?:-p|--port)(?:=|\s+)(\d+)(?=\s|$)/g;
  for (const match of command.matchAll(portPattern)) {
    if (Number(match[1]) === port) return true;
  }
  return false;
}

function isManagedServer(state) {
  if (!state || !Number.isInteger(state.pid) || !isValidPort(state.port)) return false;
  if (!isProcessAlive(state.pid)) return false;
  const command = getProcessCommand(state.pid);
  if (!command) return false;
  return command.includes("next") && /\bdev\b/.test(command) && commandUsesPort(command, state.port);
}

function fail(message) {
  console.error(`[e2e-review-server] ${message}`);
  process.exit(1);
}

function relativeToRepo(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join("/");
}

function describeState(state) {
  const port = state.port;
  return {
    url: state.url || `http://localhost:${port}`,
    seedUrl: state.seedUrl || `http://localhost:${port}/api/e2e/seed`,
    shareUrl: state.shareUrl || `http://localhost:${port}/ja/share/${SHARE_TOKEN}`,
  };
}

function printSummary(state, { reusing = false } = {}) {
  const { url, seedUrl, shareUrl } = describeState(state);
  if (reusing) {
    console.log(`E2E review server is already running (pid ${state.pid}).`);
  }
  console.log(`Base URL: ${url}`);
  console.log(`Seed URL: ${seedUrl}`);
  console.log(`Share URL: ${shareUrl} (available after opening the Seed URL)`);
  console.log(`Log: ${relativeToRepo(logFile)}`);
  console.log(`PID file: ${relativeToRepo(pidFile)}`);
  console.log("Stop: rtk pnpm --filter frontend review-server:stop");
}

async function isPortAvailable(port) {
  return await new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen({ port, host: BIND_HOST, exclusive: true }, () => {
      server.close(() => resolve(true));
    });
  });
}

function parseRequestedPort() {
  let raw = process.env.E2E_REVIEW_PORT;
  const flagIndex = args.findIndex((arg) => arg === "--port" || arg === "-p");
  if (flagIndex >= 0) {
    if (args[flagIndex + 1] === undefined) {
      fail(`Missing value for ${args[flagIndex]}`);
    }
    raw = args[flagIndex + 1];
  }
  const equalsArg = args.find((arg) => arg.startsWith("--port="));
  if (equalsArg) {
    raw = equalsArg.slice("--port=".length);
  }
  if (raw === undefined || raw === "") return DEFAULT_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    fail(`Invalid port: ${raw}`);
  }
  return port;
}

async function selectPort(desired) {
  if (RESERVED_PORTS.has(desired)) {
    fail(`Port ${desired} is reserved (Playwright uses 3111, production preview uses 3115).`);
  }
  if (await isPortAvailable(desired)) return desired;

  console.error(`[e2e-review-server] Port ${desired} is in use; selecting a free port.`);
  for (let candidate = desired + 1; candidate <= Math.min(desired + 200, 65535); candidate += 1) {
    if (RESERVED_PORTS.has(candidate)) continue;
    if (await isPortAvailable(candidate)) return candidate;
  }
  fail(`No free port found near ${desired}. Set E2E_REVIEW_PORT to an available port.`);
}

async function probeHttp(port) {
  try {
    const response = await fetch(`http://${READY_HOST}:${port}${READY_PATH}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    await response.arrayBuffer().catch(() => undefined);
    return response.status;
  } catch {
    return null;
  }
}

async function waitForHttpReady(port, timeoutMs, isAlive) {
  const deadline = Date.now() + timeoutMs;
  let lastStatus = null;
  while (Date.now() < deadline) {
    if (isAlive && !isAlive()) return { ready: false, reason: "exited", lastStatus };
    lastStatus = await probeHttp(port);
    if (lastStatus !== null && lastStatus < 500) {
      return { ready: true, lastStatus };
    }
    await sleep(500);
  }
  return { ready: false, reason: "timeout", lastStatus };
}

function tailLog(maxLines = 40) {
  try {
    const content = fs.readFileSync(logFile, "utf8").trimEnd();
    if (!content) return "(log is empty)";
    const lines = content.split(/\r?\n/);
    return lines.slice(-maxLines).join("\n");
  } catch {
    return "(log is unavailable)";
  }
}

function signalProcessGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    try {
      process.kill(pid, signal);
      return true;
    } catch {
      return false;
    }
  }
}

async function stopServer() {
  const state = readState();
  const fallbackPid = state?.pid ?? readPidFile();
  if (!state || !Number.isInteger(state.pid) || !isValidPort(state.port)) {
    removeStateFiles();
    console.log("E2E review server is not running.");
    return;
  }

  if (!isProcessAlive(state.pid) || !isManagedServer(state)) {
    removeStateFiles();
    console.log(
      `E2E review server is not running (removed stale PID state${fallbackPid ? ` for ${fallbackPid}` : ""}).`,
    );
    return;
  }

  signalProcessGroup(state.pid, "SIGTERM");
  const termDeadline = Date.now() + 10_000;
  while (Date.now() < termDeadline && isProcessAlive(state.pid)) {
    await sleep(250);
  }
  if (isProcessAlive(state.pid)) {
    signalProcessGroup(state.pid, "SIGKILL");
    const killDeadline = Date.now() + 3000;
    while (Date.now() < killDeadline && isProcessAlive(state.pid)) {
      await sleep(100);
    }
  }

  if (isProcessAlive(state.pid)) {
    console.error(`[e2e-review-server] Failed to stop E2E review server (pid ${state.pid}).`);
    process.exitCode = 1;
    return;
  }

  removeStateFiles();
  console.log(`Stopped E2E review server (pid ${state.pid}, ${state.url || `http://localhost:${state.port}`}).`);
}

async function showStatus() {
  const state = readState();
  if (!state || !isManagedServer(state)) {
    console.log("E2E review server is not running.");
    return;
  }
  const ready = await waitForHttpReady(state.port, 5000, () => isProcessAlive(state.pid));
  if (!ready.ready) {
    console.log(`E2E review server (pid ${state.pid}) is running but not ready on port ${state.port}.`);
    return;
  }
  printSummary(state, { reusing: true });
}

async function startServer() {
  const desired = parseRequestedPort();
  const port = await selectPort(desired);
  const nextBin = path.join(frontendDir, "node_modules", "next", "dist", "bin", "next");
  if (!fs.existsSync(nextBin)) {
    fail(`Next.js binary not found: ${nextBin}. Run pnpm install first.`);
  }

  fs.mkdirSync(stateDir, { recursive: true });
  const logFd = fs.openSync(logFile, "w");
  fs.writeSync(logFd, `[e2e-review-server] ${new Date().toISOString()} starting next dev on port ${port}\n`);

  const env = {
    ...process.env,
    NODE_ENV: "development",
    E2E_TEST: "true",
    E2E_COVERAGE: "false",
    NEXT_TELEMETRY_DISABLED: process.env.NEXT_TELEMETRY_DISABLED ?? "1",
  };

  let spawnError = null;
  let exited = false;
  let child;
  try {
    child = spawn(
      process.execPath,
      [nextBin, "dev", "-p", String(port), "-H", BIND_HOST],
      {
        cwd: frontendDir,
        env,
        detached: true,
        stdio: ["ignore", logFd, logFd],
      },
    );
  } catch (error) {
    fs.closeSync(logFd);
    fail(`Failed to spawn next dev: ${error instanceof Error ? error.message : String(error)}`);
  }
  fs.closeSync(logFd);

  child.once("error", (error) => {
    spawnError = error;
  });
  child.once("exit", () => {
    exited = true;
  });
  child.unref();

  const pid = child.pid;
  if (!pid) {
    if (spawnError) {
      fail(`Failed to spawn next dev: ${spawnError.message}`);
    }
    fail("Failed to spawn next dev (no PID).");
  }

  const state = {
    pid,
    port,
    url: `http://localhost:${port}`,
    seedUrl: `http://localhost:${port}/api/e2e/seed`,
    shareUrl: `http://localhost:${port}/ja/share/${SHARE_TOKEN}`,
    startedAt: new Date().toISOString(),
  };
  writeState(state);

  const result = await waitForHttpReady(port, READY_TIMEOUT_MS, () => (
    !exited && !spawnError && isProcessAlive(pid)
  ));
  if (!result.ready) {
    if (isProcessAlive(pid)) {
      signalProcessGroup(pid, "SIGTERM");
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && isProcessAlive(pid)) {
        await sleep(200);
      }
      if (isProcessAlive(pid)) signalProcessGroup(pid, "SIGKILL");
    }
    removeStateFiles();
    console.error(
      `[e2e-review-server] Failed to start next dev on port ${port} (${result.reason}${result.lastStatus ? `, last HTTP status ${result.lastStatus}` : ""}).`,
    );
    console.error(`[e2e-review-server] Log: ${relativeToRepo(logFile)}`);
    console.error(tailLog());
    process.exit(1);
  }

  console.log(`E2E review server started (pid ${pid}, port ${port}).`);
  printSummary(state);
}

async function ensureRunning() {
  const existing = readState();
  if (existing && isManagedServer(existing)) {
    const ready = await waitForHttpReady(existing.port, READY_TIMEOUT_MS, () => isProcessAlive(existing.pid));
    if (ready.ready) {
      printSummary(existing, { reusing: true });
      return;
    }
    fail(
      `Existing E2E review server (pid ${existing.pid}) is not responding on port ${existing.port}. ` +
      `Stop it with "rtk pnpm --filter frontend review-server:stop" and retry. Log: ${relativeToRepo(logFile)}`,
    );
  }
  if (existing) removeStateFiles();
  await startServer();
}

if (hasFlag("--help") || hasFlag("-h")) {
  printUsage();
} else if (hasFlag("--stop")) {
  await stopServer();
} else if (hasFlag("--status")) {
  await showStatus();
} else {
  await ensureRunning();
}
