// Captures light, dark, phone (390px), desktop (1440px), and wide (3440px) screenshots
// against a running instance using headless Chromium and the Chrome DevTools Protocol.
// Zero npm dependencies: uses Node 22 built-in fetch and WebSocket.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE_URL = process.env.SCREENSHOT_URL || 'http://127.0.0.1:3000';
const PASSWORD = process.env.DASHBOARD_PASSWORD || '';
const OUT_DIR = process.env.SCREENSHOT_DIR || 'screenshots';
const CHROME = process.env.CHROME_BIN || 'google-chrome';
const PORT = 9223;
const PROFILE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bae-chrome-'));

if (!PASSWORD) {
  console.error('DASHBOARD_PASSWORD is required');
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForDevTools(stderrBuf) {
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // Wait for Chrome to open the debugging port.
    }
    await sleep(250);
  }
  throw new Error(`Headless Chrome DevTools endpoint did not come up. stderr: ${stderrBuf.join('').slice(-500)}`);
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function main() {
  const stderrBuf = [];
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      '--disable-dev-shm-usage',
      `--user-data-dir=${PROFILE_DIR}`,
      `--remote-debugging-port=${PORT}`,
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  chrome.stderr?.on('data', (chunk) => stderrBuf.push(String(chunk)));

  try {
    const wsUrl = await waitForDevTools(stderrBuf);
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    const cdp = new CdpClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    async function setViewport(width, height) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 2,
        mobile: width <= 480,
      });
    }

    async function evalJs(expression) {
      const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.text || 'JS evaluation failed');
      }
      return res.result?.value;
    }

    async function navigate(url) {
      await cdp.send('Page.navigate', { url });
      await sleep(1000);
    }

    async function snap(filename, width, height, hash, theme) {
      await setViewport(width, height);
      await evalJs(`
        localStorage.setItem('theme', ${JSON.stringify(theme)});
        if (${JSON.stringify(theme)} === 'dark') document.documentElement.dataset.theme = 'dark';
        else delete document.documentElement.dataset.theme;
        location.hash = ${JSON.stringify(hash)};
      `);
      await sleep(700);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT_DIR, filename);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      console.log('captured:', file);
    }

    // 1. Open login page and sign in via real UI form.
    await setViewport(1440, 900);
    await navigate(BASE_URL);
    await evalJs(`
      (async () => {
        const input = document.getElementById('password');
        input.value = ${JSON.stringify(PASSWORD)};
        document.getElementById('login').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      })()
    `);
    await sleep(1500);

    // The two README pictures only: README_ONLY=1 SCREENSHOT_DIR=docs/screenshots
    if (process.env.README_ONLY) {
      for (const theme of ['light', 'dark']) {
        await snap(`team-${theme}.png`, 1440, 1190, '#team', theme);
      }
      ws.close();
      return;
    }

    // 2. Capture Team (light, dark, phone, wide), Employee, Setup, Settings,
    // and sample running, finished, and failed chats (light, dark, phone).
    await snap('team-light-1440.png', 1440, 900, '#team', 'light');
    await snap('team-dark-1440.png', 1440, 900, '#team', 'dark');
    await snap('team-phone-390.png', 390, 844, '#team', 'light');
    await snap('team-wide-3440.png', 3440, 1440, '#team', 'light');
    await snap('employee-light-1440.png', 1440, 900, '#employee/researcher', 'light');
    await snap('setup-light-1440.png', 1440, 900, '#setup', 'light');
    await snap('settings-dark-1440.png', 1440, 900, '#settings', 'dark');

    await snap('chat-running-light-1440.png', 1440, 900, '#employee/researcher/chats/working', 'light');
    await snap('chat-running-dark-1440.png', 1440, 900, '#employee/researcher/chats/working', 'dark');
    await snap('chat-running-phone-390.png', 390, 844, '#employee/researcher/chats/working', 'light');

    await snap('chat-finished-light-1440.png', 1440, 900, '#employee/researcher/chats/done', 'light');
    await snap('chat-finished-dark-1440.png', 1440, 900, '#employee/researcher/chats/done', 'dark');
    await snap('chat-finished-phone-390.png', 390, 844, '#employee/researcher/chats/done', 'light');

    await snap('chat-failed-light-1440.png', 1440, 900, '#employee/researcher/chats/failed', 'light');
    await snap('chat-failed-dark-1440.png', 1440, 900, '#employee/researcher/chats/failed', 'dark');
    await snap('chat-failed-phone-390.png', 390, 844, '#employee/researcher/chats/failed', 'light');

    // Part 3: Routines tab, build report, drop report, and build brief (light, dark, phone).
    await snap('routines-light-1440.png', 1440, 900, '#employee/researcher/routines', 'light');
    await snap('routines-dark-1440.png', 1440, 900, '#employee/researcher/routines', 'dark');
    await snap('routines-phone-390.png', 390, 844, '#employee/researcher/routines', 'light');

    await snap('research-build-light-1440.png', 1440, 900, '#employee/researcher/waiting/build', 'light');
    await snap('research-build-dark-1440.png', 1440, 900, '#employee/researcher/waiting/build', 'dark');
    await snap('research-build-phone-390.png', 390, 844, '#employee/researcher/waiting/build', 'light');

    await snap('research-drop-light-1440.png', 1440, 900, '#employee/researcher/waiting/drop', 'light');
    await snap('research-drop-dark-1440.png', 1440, 900, '#employee/researcher/waiting/drop', 'dark');
    await snap('research-drop-phone-390.png', 390, 844, '#employee/researcher/waiting/drop', 'light');

    await snap('research-brief-light-1440.png', 1440, 900, '#employee/researcher/waiting/brief', 'light');
    await snap('research-brief-dark-1440.png', 1440, 900, '#employee/researcher/waiting/brief', 'dark');
    await snap('research-brief-phone-390.png', 390, 844, '#employee/researcher/waiting/brief', 'light');

    // Career: resume, applications, one job. Outreach: companies, numbers, drafts to approve.
    for (const [name, hash] of [
      ['career', '#employee/career/waiting'],
      ['career-job', '#employee/career/waiting/job'],
      ['career-letter', '#employee/career/waiting/letter'],
      ['career-lines', '#employee/career/waiting/lines'],
      ['outreach', '#employee/outreach/waiting'],
      ['draft-waiting', '#employee/outreach/waiting/draft'],
      ['draft-flagged', '#employee/outreach/waiting/flagged'],
      ['draft-changed', '#employee/outreach/waiting/changed'],
      ['draft-unsure', '#employee/outreach/waiting/unsure'],
      ['outreach-company', '#employee/outreach/waiting/company'],
    ]) {
      await snap(`${name}-light-1440.png`, 1440, 900, hash, 'light');
      await snap(`${name}-dark-1440.png`, 1440, 900, hash, 'dark');
      await snap(`${name}-phone-390.png`, 390, 844, hash, 'light');
    }

    ws.close();
  } finally {
    chrome.kill('SIGTERM');
    await sleep(300);
    try {
      fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
    } catch {
      // Ignore transient Chrome profile lock on teardown.
    }
  }
}

main().catch((err) => {
  console.error('screenshot capture failed:', err.message);
  process.exit(1);
});
