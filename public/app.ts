(() => {
  interface BrandInfo {
    name: string;
    ownerName: string;
    logo: string;
    accentColor: string;
    currency: { code: string; symbol: string; locale: string };
    timezone: string;
    models: { everyday: string; deep: string };
  }

  interface SetupQuestion {
    key: string;
    label: string;
    suggested: string;
    skipNote: string;
    multiline?: boolean;
    inputType?: 'text' | 'textarea' | 'number' | 'timezone' | 'employee_select' | 'employee_names';
  }

  interface TeamCard {
    id: string;
    default_title: string;
    display_name: string;
    short_role: string;
    what_it_brings: string;
    what_owner_does: string;
    avatar: string;
    recommended_first: boolean;
    needs_accounts: string;
    started: boolean;
    waiting_count: number;
    last_did: { body: string; at: string; is_sample: boolean } | null;
    next_routine: { name: string; label: string; enabled: boolean } | null;
    failed_routine: { key: string; name: string; error: string; at: string | null } | null;
    month_cost: number;
    routines_enabled: number;
    routines_total: number;
  }

  interface TeamOverview {
    setup_done: boolean;
    first_employee: string;
    timezone: string;
    monthly_limit: number;
    month_spend: number;
    waiting_total: number;
    sample_count: number;
    claude_configured: boolean;
    gateway_configured: boolean;
    employees: TeamCard[];
  }

  interface EmployeeProfileSettings {
    id: string;
    default_title: string;
    display_name: string;
    avatar: string;
    has_custom_avatar: boolean;
    started: boolean;
    answers: Record<string, string>;
  }

  interface GeneralSettings {
    setup_done: boolean;
    owner_name: string;
    first_employee: string;
    owner_profile: string;
    never_write: string;
    timezone: string;
    monthly_limit: number;
  }

  interface SettingsSnapshot {
    general: GeneralSettings;
    employees: EmployeeProfileSettings[];
    claude_configured: boolean;
    gateway_configured: boolean;
    gateway_problem: string | null;
    models: { everyday: string; deep: string };
  }

  interface SetupPayload {
    questions: SetupQuestion[];
    general: GeneralSettings;
    employees: EmployeeProfileSettings[];
    claude_configured: boolean;
  }

  interface RoutineView {
    key: string;
    name: string;
    about: string;
    enabled: boolean;
    days: string[];
    days_label: string;
    run_time: string;
    next_run_label: string;
    last_run_on: string | null;
    last_run_at: string | null;
    last_status: string | null;
    last_error: string | null;
    last_summary: string | null;
    last_cost: number | null;
    last_chat_id: number | null;
    avg_cost: number | null;
    measured_runs: number;
    expected_cost_label: string;
    coming_later: string | null;
    running: boolean;
  }

  interface DraftView {
    id: number;
    kind: string;
    step: 'first' | 'followup' | 'reply' | null;
    target_id: number | null;
    recipient: string | null;
    account: string | null;
    subject: string | null;
    body: string;
    final_text: string;
    fingerprint: string | null;
    problem: { text: string; setup_field?: string } | null;
    can_approve: boolean;
    handled: boolean;
    flags: string[];
    previous: { subject: string | null; body: string; note: string | null } | null;
    return_note: string | null;
    send_error: string | null;
    notes: string | null;
    sources: Array<{ url?: string; label?: string; note?: string }>;
    status: string;
    by_gateway?: boolean;
    planned_at: string | null;
    is_sample: boolean;
    sent_at: string | null;
    updated_at: string;
  }

  interface SocialPage {
    trends: Array<{ id: number; kind: string; title: string; url: string; numbers: string | null; why: string; how: string; script: string | null; is_sample: boolean; created_at: string }>;
    month: { counted: number; needed: number; averages: Record<string, number> | null };
    has_voice: boolean;
    timezone: string;
    platforms: Record<string, { label: string; limit: number; by_gateway: boolean }>;
    limits: { waiting: number; ideas: number; shots: number };
  }

  interface OutreachPage {
    mail: Array<{ id: number; outreach_id: number; sender: string; subject: string | null; body: string; kind: string; received_at: string }>;
    mailbox: { connected: boolean; checked_at: string | null; error: string | null };
    numbers: {
      week: Record<string, number>;
      total: Record<string, number>;
      by_reason: Array<{ reason: string; sent: number; replies: number }>;
      reply_rate: number | null;
      call_rate: number | null;
      needed_for_percent: number;
    };
    numbers_are_sample: boolean;
  }

  interface ResumeEntry {
    section: string;
    title: string;
    company: string | null;
    place: string | null;
    dates: string | null;
    lines: Array<{ id?: number; text: string }>;
  }

  interface Resume {
    id: number;
    file_name: string;
    status: string;
    header: { name?: string; email?: string | null; phone?: string | null; place?: string | null; links?: string[] };
    approved_at: string | null;
    is_sample: boolean;
    created_at: string;
    entries: ResumeEntry[];
  }

  interface CareerPage {
    resumes: Array<{ job_id: number; file_name: string; headline: string; summary: string; lines: ResumeEntry[]; created_at: string }>;
    mail: Array<{ id: number; job_id: number; sender: string; subject: string | null; body: string; kind: string; handled: boolean; received_at: string }>;
    resume: { approved: Resume | null; open: Resume | null };
    mailbox: { connected: boolean; checked_at: string | null; error: string | null };
    weights: Record<string, number>;
    limits: { waiting: number; follow_ups: number };
  }

  interface EmployeeDetail {
    id: string;
    default_title: string;
    display_name: string;
    short_role: string;
    what_it_brings: string;
    what_owner_does: string;
    avatar: string;
    has_custom_avatar: boolean;
    needs_accounts: string;
    started: boolean;
    supports_owner_updates: boolean;
    work_table: 'research' | 'outreach' | 'jobs' | 'posts' | null;
    claude_configured: boolean;
    gateway_configured: boolean;
    gateway_problem: string | null;
    month_cost: number;
    monthly_limit: number;
    setup_questions: SetupQuestion[];
    setup_note: { text: string; links: Array<{ label: string; url: string }> } | null;
    outreach?: OutreachPage;
    social?: SocialPage;
    career?: CareerPage;
    setup_answers: Record<string, string>;
    research_limits?: {
      max_v1_days: number;
      max_monthly_cost: number;
      used_default_time: boolean;
      used_default_cost: boolean;
    };
    note_limits: Record<string, { maxChars: number; maxCount: number; label: string }>;
    threads: Array<{
      id: number;
      title: string;
      kind: string;
      is_sample: boolean;
      updated_at: string;
      latest_status?: string | null;
      chat_count?: number;
    }>;
    chats: Array<{
      id: number;
      thread_id: number | null;
      routine_key: string | null;
      question: string;
      answer: string | null;
      status: string;
      steps: Array<{ label: string; at?: string }>;
      live_status?: string | null;
      cost: number;
      error: string | null;
      retried_by_id?: number | null;
      is_sample: boolean;
      asked_at: string;
      finished_at?: string | null;
    }>;
    drafts: DraftView[];
    questions: Array<{
      id: number;
      question: string;
      answer: string | null;
      status: string;
      is_sample: boolean;
      asked_at: string;
    }>;
    routines: RoutineView[];
    notes: Array<{ id: number; kind: string; body: string; is_sample: boolean; at: string }>;
    activity: Array<{ id: number; employee: string; told: string | null; kind: string; body: string; is_sample: boolean; at: string }>;
    work_items: Array<Record<string, unknown>>;
    extra_items: Array<Record<string, unknown>>;
  }

  const view = document.getElementById('view') as HTMLElement;
  const drawer = document.getElementById('drawer') as HTMLDialogElement;
  const toastEl = document.getElementById('toast') as HTMLElement;
  const empNav = document.getElementById('employee-nav') as HTMLElement;

  let brand: BrandInfo = {
    name: "Builder's AI Employees",
    ownerName: 'Owner',
    logo: '/logo.svg',
    accentColor: '#3e6ae1',
    currency: { code: 'USD', symbol: '$', locale: 'en-US' },
    timezone: 'UTC',
    models: { everyday: 'claude-sonnet-5-6', deep: 'claude-opus-5-6' },
  };
  let lastOverview: TeamOverview | null = null;
  let toastTimer: number | null = null;
  let pollTimer: number | null = null;
  let pollGen = 0;
  let initialRouteChecked = false;
  let pendingChatDraft: { employeeId: string; text: string } | null = null;

  function stopPolling(): void {
    pollGen++;
    if (pollTimer !== null) {
      window.clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  type Child = Node | string | number | null | undefined | false;

  function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attrs?: Record<string, string | boolean | ((ev: Event) => void) | undefined>,
    ...children: Child[]
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === false) continue;
        if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
        } else if (v === true) {
          node.setAttribute(k, '');
        } else if (typeof v === 'string') {
          node.setAttribute(k, v);
        }
      }
    }
    for (const c of children) {
      if (c === null || c === undefined || c === false) continue;
      node.append(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return node;
  }

  function clear(node: HTMLElement): void {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function showToast(msg: string, bad = false): void {
    toastEl.textContent = msg;
    toastEl.className = bad ? 'on bad' : 'on';
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.className = '';
    }, 3400);
  }

  async function apiFetch<T>(url: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers: options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    if (res.status === 401) {
      location.reload();
      throw new Error('Session expired');
    }
    const data = (await res.json()) as T & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function fmtMoney(amount: number): string {
    const n = Number(amount) || 0;
    return '$' + n.toFixed(n > 0 && n < 0.01 ? 4 : 2);
  }

  function fmtDate(iso: string | null | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function fmtDateTime(iso: string | null | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function safeHttps(url: unknown): string | null {
    if (typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (!/^https:\/\/[^\s]+$/i.test(trimmed)) return null;
    try {
      const u = new URL(trimmed);
      return u.protocol === 'https:' ? u.href : null;
    } catch {
      return null;
    }
  }

  // Safe DOM-only Markdown renderer: headings, unordered/ordered lists, tables,
  // inline code, bold, Markdown links, and bare https:// links. Never uses innerHTML.
  function appendInline(parent: HTMLElement, text: string): void {
    const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https:\/\/[^)\s]+\)|https:\/\/[^\s<>]+)/g;
    let cursor = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > cursor) {
        parent.append(document.createTextNode(text.slice(cursor, match.index)));
      }
      const token = match[0];
      if (token.startsWith('`') && token.endsWith('`')) {
        parent.append(el('code', undefined, token.slice(1, -1)));
      } else if (token.startsWith('**') && token.endsWith('**')) {
        parent.append(el('strong', undefined, token.slice(2, -2)));
      } else if (token.startsWith('[')) {
        const parts = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/.exec(token);
        const href = parts ? safeHttps(parts[2]) : null;
        if (parts && href) {
          parent.append(el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, parts[1]));
        } else {
          parent.append(document.createTextNode(token));
        }
      } else {
        let rawUrl = token;
        let trail = '';
        while (rawUrl.length > 8 && /[.,);:!?]$/.test(rawUrl)) {
          trail = rawUrl.slice(-1) + trail;
          rawUrl = rawUrl.slice(0, -1);
        }
        const href = safeHttps(rawUrl);
        if (href) {
          parent.append(el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, rawUrl));
          if (trail) parent.append(document.createTextNode(trail));
        } else {
          parent.append(document.createTextNode(token));
        }
      }
      cursor = pattern.lastIndex;
    }
    if (cursor < text.length) {
      parent.append(document.createTextNode(text.slice(cursor)));
    }
  }

  function splitTableRow(line: string): string[] {
    const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return trimmed.split('|').map((cell) => cell.trim());
  }

  function isTableSeparator(line: string): boolean {
    const trimmed = line.trim();
    if (!trimmed.includes('-')) return false;
    return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed);
  }

  function renderProse(text: string): HTMLElement {
    const wrap = el('div', { class: 'prose' });
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    let i = 0;

    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        i++;
        continue;
      }

      // Headings (#, ##, ###, ####)
      const headMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (headMatch) {
        const tag = headMatch[1].length <= 2 ? 'h3' : 'h4';
        const heading = el(tag);
        appendInline(heading, headMatch[2].trim());
        wrap.append(heading);
        i++;
        continue;
      }

      // Markdown table (header line + | --- | separator line + body rows)
      if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        const headerCells = splitTableRow(trimmed);
        const theadRow = el('tr');
        for (const cell of headerCells) {
          const th = el('th');
          appendInline(th, cell);
          theadRow.append(th);
        }
        const tbody = el('tbody');
        i += 2;
        while (i < lines.length) {
          const rowLine = lines[i].trim();
          if (!rowLine || !rowLine.includes('|')) break;
          const cells = splitTableRow(rowLine);
          const tr = el('tr');
          for (let c = 0; c < Math.max(headerCells.length, cells.length); c++) {
            const td = el('td');
            appendInline(td, cells[c] || '');
            tr.append(td);
          }
          tbody.append(tr);
          i++;
        }
        wrap.append(
          el(
            'div',
            { class: 'prose-table-wrap' },
            el('table', { class: 'prose-table' }, el('thead', undefined, theadRow), tbody),
          ),
        );
        continue;
      }

      // Unordered list (- or * bullets)
      if (/^[-*]\s+/.test(trimmed)) {
        const ul = el('ul');
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          const li = el('li');
          appendInline(li, lines[i].trim().replace(/^[-*]\s+/, ''));
          ul.append(li);
          i++;
        }
        wrap.append(ul);
        continue;
      }

      // Ordered list (1. 2. ...)
      if (/^\d+\.\s+/.test(trimmed)) {
        const ol = el('ol');
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          const li = el('li');
          appendInline(li, lines[i].trim().replace(/^\d+\.\s+/, ''));
          ol.append(li);
          i++;
        }
        wrap.append(ol);
        continue;
      }

      // Regular paragraph (stops before blank lines, headings, lists, or tables)
      const p = el('p');
      let lineCount = 0;
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (
          !cur ||
          /^#{1,4}\s+/.test(cur) ||
          /^[-*]\s+/.test(cur) ||
          /^\d+\.\s+/.test(cur) ||
          (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
        ) {
          break;
        }
        if (lineCount > 0) p.append(document.createElement('br'));
        appendInline(p, cur);
        lineCount++;
        i++;
      }
      wrap.append(p);
    }
    return wrap;
  }

  function samplePill(isSample: unknown): HTMLElement | null {
    return isSample ? el('span', { class: 'pill pill--sample' }, 'Sample') : null;
  }

  // Crops any chosen image to a centered square and shrinks it under the 200 KB server limit.
  function prepareSquareAvatar(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
          if (!side) {
            reject(new Error('That picture could not be read.'));
            return;
          }
          const sx = Math.floor(((img.naturalWidth || img.width) - side) / 2);
          const sy = Math.floor(((img.naturalHeight || img.height) - side) / 2);
          const attempts: Array<[number, number]> = [
            [256, 0.85],
            [256, 0.7],
            [192, 0.65],
            [160, 0.55],
          ];
          for (const [size, quality] of attempts) {
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Image resizing is unavailable in this browser.'));
              return;
            }
            ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            const base64 = dataUrl.split(',')[1] || '';
            const byteLen = Math.floor((base64.length * 3) / 4);
            if (byteLen <= 190 * 1024) {
              resolve(dataUrl);
              return;
            }
          }
          reject(new Error('Could not shrink that picture under 200 KB.'));
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('That file could not be opened as an image.'));
      };
      img.src = objectUrl;
    });
  }

  function openDrawer(title: string, bodyNodes: Child[], footNodes: Child[] = []): void {
    if (drawer.open) drawer.close();
    clear(drawer);
    const closeBtn = el('button', { type: 'button', class: 'btn btn--sm', onClick: () => drawer.close() }, 'Close');
    const head = el('div', { class: 'drawer__head' }, el('h2', { id: 'drawer-title' }, title), closeBtn);
    const body = el('div', { class: 'drawer__body' }, ...bodyNodes);
    const container = el('div', { class: 'drawer' }, head, body);
    if (footNodes.length) {
      container.append(el('div', { class: 'drawer__foot' }, ...footNodes));
    }
    drawer.append(container);
    drawer.showModal();
  }

  drawer.addEventListener('click', (ev: MouseEvent) => {
    if (ev.target === drawer) drawer.close();
  });

  function updateSidebar(overview: TeamOverview, activeRoute: string): void {
    clear(empNav);
    for (const emp of overview.employees) {
      const href = `#employee/${emp.id}`;
      const isCurrent = activeRoute === `employee/${emp.id}`;
      const link = el(
        'a',
        { href, 'aria-current': isCurrent ? 'page' : undefined },
        el('span', undefined, emp.display_name),
        emp.waiting_count > 0 ? el('span', { class: 'side__badge' }, emp.waiting_count) : null,
      );
      empNav.append(link);
    }
    for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('.side nav > a'))) {
      const target = a.dataset.nav || '';
      if (target === activeRoute) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const currentNav = document.querySelector<HTMLAnchorElement>('.side nav a[aria-current="page"]');
    if (currentNav && typeof currentNav.scrollIntoView === 'function') {
      currentNav.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  }

  function claudeQuietNotice(): HTMLElement {
    return el(
      'div',
      { class: 'notice notice--quiet' },
      el(
        'span',
        undefined,
        'No Claude key is configured yet. Set ',
        el('code', undefined, 'ANTHROPIC_API_KEY=...'),
        ' in ',
        el('code', undefined, '.env'),
        ' and restart to run employees. You can view sample data and finish setup first.',
      ),
    );
  }

  function sampleBanner(count: number): HTMLElement {
    return el(
      'div',
      { class: 'notice notice--sample' },
      el(
        'span',
        undefined,
        `Showing ${count} clearly marked sample items so you can look around. Clear them anytime with `,
        el('code', undefined, 'docker compose exec app npm run sample:clear'),
        ' (or ',
        el('code', undefined, 'npm run sample:clear'),
        ' when running Node directly).',
      ),
    );
  }

  /* 1. Team page */

  function renderTeam(overview: TeamOverview): void {
    clear(view);
    const headActions: Child[] = [];
    if (!overview.setup_done) {
      headActions.push(el('a', { class: 'btn btn--primary', href: '#setup' }, 'Finish setup'));
    }
    headActions.push(el('a', { class: 'btn', href: '#settings' }, 'Settings'));

    view.append(
      el(
        'div',
        { class: 'head' },
        el(
          'div',
          undefined,
          el('h1', undefined, 'Team'),
          el('p', undefined, 'Four AI employees that prepare work on a schedule. Nothing goes out without your approval.'),
        ),
        el('div', { class: 'head__actions' }, ...headActions),
      ),
    );

    if (overview.sample_count > 0) view.append(sampleBanner(overview.sample_count));
    if (!overview.claude_configured) view.append(claudeQuietNotice());

    const activeCount = overview.employees.filter((e) => e.started).length;
    const enabledRoutines = overview.employees.reduce((s, e) => s + e.routines_enabled, 0);
    const nextRun = overview.employees.find((e) => e.next_routine && e.next_routine.enabled)?.next_routine
      || overview.employees[0]?.next_routine
      || null;

    view.append(
      el(
        'section',
        { class: 'tiles', 'aria-label': 'Team summary' },
        el(
          'div',
          { class: 'tile' },
          el('div', { class: 'tile__label' }, 'Waiting on you'),
          el('div', { class: 'tile__value' }, overview.waiting_total),
          el('div', { class: 'tile__note' }, overview.waiting_total === 1 ? '1 item needs your call' : `${overview.waiting_total} items across the team`),
        ),
        el(
          'div',
          { class: 'tile' },
          el('div', { class: 'tile__label' }, 'Employees started'),
          el('div', { class: 'tile__value' }, `${activeCount} / ${overview.employees.length}`),
          el('div', { class: 'tile__note' }, enabledRoutines ? `${enabledRoutines} routines active` : 'Routines stay off until started'),
        ),
        el(
          'div',
          { class: 'tile' },
          el('div', { class: 'tile__label' }, 'Next on the clock'),
          el('div', { class: 'tile__value' }, nextRun ? (nextRun.enabled ? 'On' : 'Paused') : 'None'),
          el('div', { class: 'tile__note' }, nextRun ? `${nextRun.name} (${nextRun.label})` : 'No routines scheduled'),
        ),
        el(
          'div',
          { class: 'tile' },
          el('div', { class: 'tile__label' }, 'Cost this month'),
          el('div', { class: 'tile__value' }, fmtMoney(overview.month_spend)),
          el('div', { class: 'tile__note' }, `Limit ${fmtMoney(overview.monthly_limit)} (${overview.timezone})`),
        ),
      ),
    );

    const grid = el('section', { class: 'team-grid', 'aria-label': 'AI employees' });
    for (const emp of overview.employees) {
      const statusBadge = emp.started
        ? el('span', { class: 'pill pill--active' }, 'Started')
        : el('span', { class: 'pill pill--idle' }, 'Not started yet');
      const roleLine = emp.display_name !== emp.default_title
        ? `${emp.default_title} · ${emp.short_role}`
        : emp.short_role;

      const lastText = emp.last_did
        ? `${emp.last_did.body} (${fmtDate(emp.last_did.at)})`
        : 'Nothing run yet';
      const nextText = emp.next_routine
        ? `${emp.next_routine.name} · ${emp.next_routine.label}${emp.next_routine.enabled ? '' : ' (off)'}`
        : 'No routines';

      const card = el(
        'article',
        { class: 'emp-card' },
        el(
          'div',
          { class: 'emp-card__top' },
          el('img', { class: 'emp-avatar', src: emp.avatar, alt: '', width: '48', height: '48' }),
          el(
            'div',
            { class: 'emp-card__title' },
            el('h2', undefined, emp.display_name),
            el('p', undefined, roleLine),
          ),
          statusBadge,
        ),
        el(
          'dl',
          { class: 'emp-card__meta' },
          el(
            'div',
            undefined,
            el('dt', undefined, 'Waiting on you'),
            el('dd', undefined, emp.waiting_count > 0 ? `${emp.waiting_count} waiting` : 'Nothing waiting'),
          ),
          el(
            'div',
            undefined,
            el('dt', undefined, 'Cost this month'),
            el('dd', undefined, fmtMoney(emp.month_cost)),
          ),
          el(
            'div',
            undefined,
            el('dt', undefined, 'Did last'),
            el('dd', undefined, lastText, samplePill(emp.last_did?.is_sample)),
          ),
          el(
            'div',
            undefined,
            el('dt', undefined, 'Runs next'),
            el('dd', undefined, nextText),
          ),
        ),
        emp.failed_routine
          ? el(
              'div',
              { class: 'routine-alert' },
              el('strong', undefined, `${emp.failed_routine.name} failed: `),
              emp.failed_routine.error,
            )
          : null,
        el(
          'div',
          { class: 'emp-card__foot' },
          el('span', { class: 'muted' }, emp.recommended_first && !emp.started ? 'Recommended first' : emp.what_owner_does),
          el(
            'div',
            { class: 'head__actions' },
            !emp.started
              ? el('a', { class: 'btn btn--primary btn--sm', href: `#start/${emp.id}` }, 'Start')
              : null,
            el('a', { class: 'btn btn--sm', href: `#employee/${emp.id}` }, 'Open'),
          ),
        ),
      );
      grid.append(card);
    }
    view.append(grid);
  }

  /* 2. General first-sign-in setup wizard (one screen at a time) */

  async function renderGeneralSetup(): Promise<void> {
    const payload = await apiFetch<SetupPayload>('/api/setup');
    const questions = payload.questions;
    const draft: {
      first_employee: string;
      employee_names: Record<string, string>;
      owner_profile: string;
      never_write: string;
      timezone: string;
      monthly_limit: string;
    } = {
      first_employee: payload.general.first_employee || 'researcher',
      employee_names: Object.fromEntries(payload.employees.map((e) => [e.id, e.display_name])),
      owner_profile: payload.general.owner_profile || '',
      never_write: payload.general.never_write || '',
      timezone: payload.general.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      monthly_limit: String(payload.general.monthly_limit ?? 20),
    };
    let step = 0;

    async function saveAll(): Promise<void> {
      try {
        const payloadBody: Record<string, unknown> = {
          first_employee: draft.first_employee,
          employee_names: draft.employee_names,
          owner_profile: draft.owner_profile,
          never_write: draft.never_write,
          timezone: draft.timezone,
          mark_done: true,
        };
        const trimmedLimit = draft.monthly_limit.trim();
        if (trimmedLimit !== '') {
          payloadBody.monthly_limit = trimmedLimit;
        }
        const saved = await apiFetch<SettingsSnapshot>('/api/setup', {
          method: 'POST',
          body: payloadBody,
        });
        showToast(
          saved.general.monthly_limit === 0
            ? 'Workspace setup saved. With a $0 limit, no Claude runs will start.'
            : 'Workspace setup saved.',
        );
        location.hash = '#team';
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not save setup.', true);
      }
    }

    function drawStep(): void {
      clear(view);
      const q = questions[step];
      const wrap = el('section', { class: 'wizard' });

      wrap.append(
        el(
          'div',
          { class: 'head' },
          el(
            'div',
            undefined,
            el('h1', undefined, 'Workspace setup'),
            el('p', undefined, 'Answer what helps now. Every question can be skipped and changed later in Settings.'),
          ),
          el('a', { class: 'btn btn--sm', href: '#team' }, 'Explore team'),
        ),
      );

      if (!payload.claude_configured) wrap.append(claudeQuietNotice());

      const progress = el('progress', { class: 'wizard__progress', max: String(questions.length), value: String(step + 1) });
      const card = el('div', { class: 'card' });
      card.append(
        el('div', { class: 'wizard__step' }, `Question ${step + 1} of ${questions.length}`),
        progress,
        el('h2', { class: 'wizard__q' }, q.label),
      );

      if (q.inputType === 'employee_select') {
        const grid = el('div', { class: 'choice-grid' });
        const roleHints = new Map((lastOverview?.employees || []).map((e) => [e.id, e.short_role]));
        for (const emp of payload.employees) {
          const pressed = draft.first_employee === emp.id;
          const btn = el(
            'button',
            {
              type: 'button',
              class: 'choice',
              'aria-pressed': pressed ? 'true' : 'false',
              onClick: () => {
                draft.first_employee = emp.id;
                drawStep();
              },
            },
            el('img', { class: 'emp-avatar', src: emp.avatar, alt: '', width: '40', height: '40' }),
            el(
              'div',
              undefined,
              el('strong', undefined, emp.display_name),
              el('span', undefined, emp.id === 'researcher' ? 'Suggested first. Writes to nobody and needs no accounts.' : (roleHints.get(emp.id) || emp.default_title)),
            ),
          );
          grid.append(btn);
        }
        card.append(grid);
      } else if (q.inputType === 'employee_names') {
        const list = el('div', { class: 'name-list' });
        for (const emp of payload.employees) {
          const inputId = `setup-name-${emp.id}`;
          const input = el('input', {
            id: inputId,
            type: 'text',
            value: draft.employee_names[emp.id] || emp.default_title,
            placeholder: emp.default_title,
            maxlength: '60',
            onInput: (ev) => {
              draft.employee_names[emp.id] = (ev.target as HTMLInputElement).value;
            },
          });
          list.append(
            el('div', { class: 'name-row' }, el('label', { for: inputId }, emp.default_title), input),
          );
        }
        card.append(list);
      } else if (q.inputType === 'textarea') {
        const key = q.key as 'owner_profile' | 'never_write';
        const area = el('textarea', {
          id: `setup-${q.key}`,
          rows: '5',
          placeholder: q.key === 'owner_profile'
            ? 'Example: I build small internal tools and automations for service teams. Built 3 self-hosted apps in Node and Postgres.'
            : 'Example: Client names, employer name, personal location, unreleased product names.',
          onInput: (ev) => {
            draft[key] = (ev.target as HTMLTextAreaElement).value;
          },
        });
        area.value = draft[key];
        card.append(el('label', { for: `setup-${q.key}`, class: 'visually-hidden' }, q.label), area);
      } else if (q.inputType === 'timezone') {
        const detected = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        card.append(
          el(
            'div',
            { class: 'wizard__suggest' },
            el('span', undefined, `Detected browser time zone: ${detected}`),
            el(
              'button',
              {
                type: 'button',
                class: 'btn btn--sm',
                onClick: () => {
                  draft.timezone = detected;
                  drawStep();
                },
              },
              'Use detected',
            ),
          ),
        );
        const input = el('input', {
          id: 'setup-timezone',
          type: 'text',
          value: draft.timezone,
          placeholder: 'UTC, America/New_York, Europe/London',
          onInput: (ev) => {
            draft.timezone = (ev.target as HTMLInputElement).value;
          },
        });
        card.append(el('label', { for: 'setup-timezone' }, 'IANA time zone'), input);
      } else if (q.inputType === 'number') {
        card.append(
          el(
            'div',
            { class: 'wizard__suggest' },
            el('span', undefined, `Suggested starting limit: $${q.suggested} / month. Also set a limit in the Claude Console.`),
            el(
              'button',
              {
                type: 'button',
                class: 'btn btn--sm',
                onClick: () => {
                  draft.monthly_limit = q.suggested;
                  drawStep();
                },
              },
              `Use $${q.suggested}`,
            ),
          ),
        );
        const input = el('input', {
          id: 'setup-limit',
          type: 'number',
          min: '0',
          max: '10000',
          step: '1',
          value: draft.monthly_limit,
          onInput: (ev) => {
            draft.monthly_limit = (ev.target as HTMLInputElement).value;
          },
        });
        card.append(el('label', { for: 'setup-limit' }, 'Monthly limit (USD)'), input);
      }

      card.append(el('p', { class: 'wizard__skip-note' }, q.skipNote));

      const isLast = step === questions.length - 1;
      const backBtn = step > 0
        ? el('button', { type: 'button', class: 'btn', onClick: () => { step--; drawStep(); } }, 'Back')
        : el('span');
      const skipBtn = el(
        'button',
        {
          type: 'button',
          class: 'link',
          onClick: () => {
            if (isLast) void saveAll();
            else { step++; drawStep(); }
          },
        },
        isLast ? 'Skip and finish' : 'Skip',
      );
      const nextBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary',
          onClick: () => {
            if (isLast) void saveAll();
            else { step++; drawStep(); }
          },
        },
        isLast ? 'Save setup' : 'Next',
      );

      card.append(
        el('div', { class: 'wizard__actions' }, backBtn, el('div', { class: 'wizard__right' }, skipBtn, nextBtn)),
      );
      wrap.append(card);
      view.append(wrap);
    }

    drawStep();
  }

  /* 3. Per-employee Start setup flow (one question at a time) */

  async function renderEmployeeStart(id: string, onlyField?: string): Promise<void> {
    const detail = await apiFetch<EmployeeDetail>(`/api/employees/${encodeURIComponent(id)}`);
    const questions = detail.setup_questions;
    const answers: Record<string, string> = { ...detail.setup_answers };
    // Pre-fill suggestions only for questions never answered or skipped before.
    for (const q of questions) {
      if (!Object.prototype.hasOwnProperty.call(answers, q.key) && q.suggested) {
        answers[q.key] = q.suggested;
      }
    }
    const asked = questions.findIndex((q) => q.key === onlyField);
    const single = asked >= 0;
    let step = single ? asked : 0;

    async function saveOne(): Promise<void> {
      const key = questions[step].key;
      try {
        await apiFetch(`/api/employees/${encodeURIComponent(id)}/setup`, { method: 'PATCH', body: { answers: { [key]: answers[key] || '' } } });
        showToast('Saved.');
        location.hash = `#employee/${id}/waiting`;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not save.', true);
      }
    }

    async function finish(): Promise<void> {
      try {
        await apiFetch<SettingsSnapshot>(`/api/employees/${encodeURIComponent(id)}/start`, {
          method: 'POST',
          body: { answers },
        });
        showToast(`${detail.display_name} is ready. Routines stay off until you switch them on.`);
        location.hash = `#employee/${id}`;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not save answers.', true);
      }
    }

    function draw(): void {
      clear(view);
      const wrap = el('section', { class: 'wizard' });
      wrap.append(
        el(
          'div',
          { class: 'head' },
          el(
            'div',
            { class: 'emp-head__id' },
            el('img', { class: 'emp-avatar', src: detail.avatar, alt: '', width: '48', height: '48' }),
            el(
              'div',
              undefined,
              el('h1', undefined, `Start ${detail.display_name}`),
              el('p', undefined, detail.needs_accounts),
            ),
          ),
          el('a', { class: 'btn btn--sm', href: `#employee/${id}` }, 'Cancel'),
        ),
      );

      if (!questions.length) {
        wrap.append(
          el(
            'div',
            { class: 'card' },
            el('p', undefined, 'This employee has no extra setup questions.'),
            el('div', { class: 'wizard__actions' }, el('span'), el('button', { type: 'button', class: 'btn btn--primary', onClick: () => void finish() }, 'Start employee')),
          ),
        );
        view.append(wrap);
        return;
      }

      const setupNote = detail.setup_note;
      if (setupNote) {
        const links = setupNote.links.map((l) =>
          el('a', { class: 'link--inline', href: safeHttps(l.url) || '#', target: '_blank', rel: 'noopener noreferrer' }, l.label),
        );
        wrap.append(
          el('div', { class: 'notice notice--quiet' }, el('div', undefined, el('p', undefined, setupNote.text), el('p', { class: 'inline-links' }, ...links))),
        );
      }

      const q = questions[step];
      const progress = el('progress', { class: 'wizard__progress', max: String(questions.length), value: String(step + 1) });
      const card = el('div', { class: 'card' });
      card.append(
        el('div', { class: 'wizard__step' }, single ? 'One answer to change' : `Question ${step + 1} of ${questions.length}`),
        progress,
        el('h2', { class: 'wizard__q' }, q.label),
      );

      if (q.suggested) {
        card.append(
          el(
            'div',
            { class: 'wizard__suggest' },
            el('span', undefined, `Suggested: ${q.suggested}`),
            el(
              'button',
              {
                type: 'button',
                class: 'btn btn--sm',
                onClick: () => {
                  answers[q.key] = q.suggested;
                  draw();
                },
              },
              'Use suggested',
            ),
          ),
        );
      }

      const inputId = `emp-q-${q.key}`;
      const field = q.multiline
        ? el('textarea', {
            id: inputId,
            rows: '4',
            onInput: (ev) => {
              answers[q.key] = (ev.target as HTMLTextAreaElement).value;
            },
          })
        : el('input', {
            id: inputId,
            type: 'text',
            onInput: (ev) => {
              answers[q.key] = (ev.target as HTMLInputElement).value;
            },
          });
      field.value = answers[q.key] || '';
      card.append(el('label', { for: inputId, class: 'visually-hidden' }, q.label), field);
      card.append(el('p', { class: 'wizard__skip-note' }, q.skipNote));

      const isLast = step === questions.length - 1;
      const backBtn = step > 0
        ? el('button', { type: 'button', class: 'btn', onClick: () => { step--; draw(); } }, 'Back')
        : el('span');
      const skipBtn = el(
        'button',
        {
          type: 'button',
          class: 'link',
          onClick: () => {
            answers[q.key] = '';
            if (isLast) void finish();
            else { step++; draw(); }
          },
        },
        isLast ? 'Skip and start' : 'Skip',
      );
      const nextBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary',
          onClick: () => {
            if (isLast) void finish();
            else { step++; draw(); }
          },
        },
        isLast ? 'Save and start' : 'Next',
      );

      if (single) {
        card.append(
          el('div', { class: 'wizard__actions' }, el('span'), el('button', { type: 'button', class: 'btn btn--primary', onClick: () => void saveOne() }, 'Save')),
        );
        wrap.append(card);
        view.append(wrap);
        return;
      }

      card.append(
        el('div', { class: 'wizard__actions' }, backBtn, el('div', { class: 'wizard__right' }, skipBtn, nextBtn)),
      );
      wrap.append(card);
      view.append(wrap);
    }

    draw();
  }

  /* 4. Employee detail page (Chats, Waiting on you, Routines, Memory, Activity) */

  async function renderEmployee(id: string, requestedTab?: string, requestedSub?: string): Promise<void> {
    stopPolling();
    const detail = await apiFetch<EmployeeDetail>(`/api/employees/${encodeURIComponent(id)}`);
    const tabs: Array<{ key: string; label: string }> = [
      { key: 'chats', label: 'Chats' },
      { key: 'waiting', label: 'Waiting on you' },
      { key: 'routines', label: 'Routines' },
      { key: 'memory', label: 'Memory' },
      { key: 'activity', label: 'Activity' },
    ];
    let activeTab = tabs.some((t) => t.key === requestedTab) ? (requestedTab as string) : 'waiting';
    let selectedThreadId: number | null = null;
    if (requestedSub === 'new') {
      selectedThreadId = null;
    } else if (requestedSub && /^\d+$/.test(requestedSub)) {
      selectedThreadId = Number(requestedSub);
    } else if (requestedSub) {
      // Allow status shortcuts like #employee/researcher/chats/working|done|failed for direct inspection.
      const matchThread = detail.threads.find((t) => t.latest_status === requestedSub);
      if (matchThread) {
        selectedThreadId = matchThread.id;
      } else {
        const matchChat = detail.chats.find((c) => c.status === requestedSub && c.thread_id);
        if (matchChat && matchChat.thread_id) selectedThreadId = matchChat.thread_id;
      }
    }
    if (selectedThreadId === null && requestedSub !== 'new' && detail.threads.length > 0) {
      selectedThreadId = detail.threads[0].id;
    }
    const loadedThreads = new Map<number, EmployeeDetail['chats']>();

    const STEP_LABEL: Record<string, string> = { first: 'First message', followup: 'Follow-up', reply: 'Answer to them' };
    const DRAFT_STATUS: Record<string, { label: string; pill: string }> = {
      waiting: { label: 'Waiting for you', pill: 'pill--wait' },
      approved: { label: 'Approved', pill: 'pill--active' },
      returned: { label: 'Being rewritten', pill: 'pill--idle' },
      sending: { label: 'Sending', pill: 'pill--idle' },
      unsure: { label: 'Check if it arrived', pill: 'pill--warn' },
      sent: { label: 'Sent', pill: 'pill--active' },
      sent_by_hand: { label: 'You sent it', pill: 'pill--active' },
      dropped: { label: 'Dropped', pill: 'pill--idle' },
    };

    const OPEN_DRAFT = ['waiting', 'approved', 'returned', 'sending', 'unsure'];
    const KIND_LABEL: Record<string, string> = { letter: 'Letter', answers: 'Form answers' };
    // Texts for an application form. The owner copies them, and they count as used with "I applied".
    const isForm = (d: DraftView): boolean => d.kind in KIND_LABEL;

    const platformName = (key: unknown): string => detail.social?.platforms[String(key)]?.label || String(key || 'Any account');
    // A moment on the workspace clock, as the planned time is meant.
    const onClock = (iso: string, options: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat('en-US', { timeZone: detail.social?.timezone, ...options }).format(new Date(iso));
    const plannedText = (iso: string): string => onClock(iso, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    // The form of a datetime-local field: 2026-05-04T14:00.
    const plannedInput = (iso: string): string =>
      `${new Intl.DateTimeFormat('en-CA', { timeZone: detail.social?.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))}T${onClock(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;

    function draftState(d: DraftView): { label: string; pill: string } {
      if (d.kind === 'post') {
        if (d.status === 'sending') return { label: 'Posting', pill: 'pill--idle' };
        if (d.status === 'unsure') return { label: 'Check if it is out', pill: 'pill--warn' };
        if (d.status === 'sent') return { label: 'Posted', pill: 'pill--active' };
        if (d.status === 'sent_by_hand') return { label: 'You posted it', pill: 'pill--active' };
      }
      return DRAFT_STATUS[d.status] || { label: d.status, pill: 'pill--idle' };
    }

    function draftTitle(d: DraftView): string {
      return d.subject || KIND_LABEL[d.kind] || (d.step ? STEP_LABEL[d.step] : `${d.kind} draft`);
    }

    function fact(label: string, value: Child): HTMLElement | null {
      return value === null || value === undefined || value === '' || value === false
        ? null
        : el('div', undefined, el('dt', undefined, label), el('dd', undefined, value));
    }

    function copyText(text: string, done: string): void {
      if (!navigator.clipboard) {
        showToast('Could not access the clipboard. Select the text and copy it.', true);
        return;
      }
      navigator.clipboard.writeText(text).then(
        () => showToast(done),
        () => showToast('Could not access the clipboard. Select the text and copy it.', true),
      );
    }

    // The first click only asks. The second one, within a few seconds, does it.
    function sureButton(label: string, sure: string, act: () => Promise<void>): HTMLButtonElement {
      let armed = false;
      const btn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--danger btn--sm',
          onClick: () => {
            if (armed) {
              btn.disabled = true;
              void act();
              return;
            }
            armed = true;
            btn.textContent = sure;
            window.setTimeout(() => {
              armed = false;
              btn.textContent = label;
            }, 5000);
          },
        },
        label,
      );
      return btn;
    }

    // Marks the words that are new and the words that went away.
    function wordDiff(before: string, after: string): HTMLElement {
      const a = before.match(/\s*\S+/g) || [];
      const b = after.match(/\s*\S+/g) || [];
      const w = b.length + 1;
      const best = new Uint16Array((a.length + 1) * w);
      for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
          best[i * w + j] = a[i] === b[j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
        }
      }
      const out = el('div', { class: 'mail-text' });
      const put = (tag: 'span' | 'ins' | 'del', text: string): void => {
        const last = out.lastElementChild;
        if (last && last.tagName.toLowerCase() === tag) last.append(text);
        else out.append(el(tag, undefined, text));
      };
      let i = 0;
      let j = 0;
      while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) {
          put('span', a[i]);
          i++;
          j++;
        } else if (j >= b.length || (i < a.length && best[(i + 1) * w + j] >= best[i * w + j + 1])) {
          put('del', a[i++]);
        } else {
          put('ins', b[j++]);
        }
      }
      return out;
    }

    // Sends one decision about a draft, then shows the page as it is now.
    async function decideDraft(d: DraftView, path: string, body: Record<string, unknown>, said: (now: DraftView) => string): Promise<void> {
      try {
        const now = await apiFetch<DraftView>(`/api/drafts/${d.id}${path}`, { method: path ? 'POST' : 'PATCH', body });
        drawer.close();
        const needsALook = now.status === 'unsure' || (now.status === 'waiting' && Boolean(now.send_error));
        showToast(said(now), needsALook);
        await refreshWaiting();
        if (!path || needsALook) openDraftDrawer(now);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'That did not work.';
        await refreshWaiting();
        const fresh = await apiFetch<DraftView>(`/api/drafts/${d.id}`).catch(() => null);
        if (fresh) openDraftDrawer(fresh, message);
        else showToast(message, true);
      }
    }

    async function refreshWaiting(): Promise<void> {
      const overview = await apiFetch<TeamOverview>('/api/team');
      updateSidebar(overview, `employee/${id}`);
      await renderEmployee(id, 'waiting');
    }

    function openDraftForm(d: DraftView, what: 'edit' | 'back'): void {
      const cancel = el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openDraftDrawer(d) }, 'Cancel');
      if (what === 'back') {
        const note = el('textarea', { id: 'draft-note', rows: '4', maxlength: '2000', placeholder: 'What should change? One or two sentences are enough.' });
        const go = el(
          'button',
          {
            type: 'button',
            class: 'btn btn--primary',
            onClick: () => {
              if (!note.value.trim()) {
                note.focus();
                return;
              }
              go.disabled = true;
              void decideDraft(d, '/send-back', { note: note.value }, () => 'Sent back. The new version comes in here.');
            },
          },
          'Send back',
        );
        openDrawer(
          'Send back with a note',
          [el('label', { for: 'draft-note' }, 'Your note'), note, el('h3', undefined, 'The draft now'), el('div', { class: 'mail-text' }, d.body)],
          [cancel, go],
        );
        note.focus();
        return;
      }
      const isPost = d.kind === 'post';
      const isMail = d.kind !== 'message' && !isForm(d) && !isPost;
      const planned = el('input', { id: 'draft-planned', type: 'datetime-local', value: d.planned_at ? plannedInput(d.planned_at) : '' });
      const limit = isPost ? detail.social?.platforms[String(d.account)]?.limit : undefined;
      const to = el('input', { id: 'draft-to', type: 'email', value: d.recipient || '', maxlength: '320' });
      const subject = el('input', { id: 'draft-subject', type: 'text', value: d.subject || '', maxlength: '200' });
      const text = el('textarea', { id: 'draft-body', rows: '12', maxlength: '20000' });
      text.value = d.body;
      const save = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary',
          onClick: () => {
            save.disabled = true;
            void decideDraft(
              d,
              '',
              { fingerprint: d.fingerprint, body: text.value, ...(isMail ? { subject: subject.value, recipient: to.value } : isPost ? { subject: subject.value, planned_local: planned.value } : {}) },
              () => 'Saved. Read it once more, then approve.',
            );
          },
        },
        'Save',
      );
      openDrawer(
        'Edit draft',
        [
          el(
            'div',
            { class: 'form-stack' },
            isMail ? el('div', undefined, el('label', { for: 'draft-to' }, 'To'), to) : null,
            isMail || isPost ? el('div', undefined, el('label', { for: 'draft-subject' }, isPost ? 'Title' : 'Subject'), subject) : null,
            el('div', undefined, el('label', { for: 'draft-body' }, 'Text'), text, limit ? el('p', { class: 'field-hint' }, `${platformName(d.account)} takes ${limit.toLocaleString('en-US')} characters.`) : null),
            isPost
              ? el('div', undefined, el('label', { for: 'draft-planned' }, 'Planned for'), planned, el('p', { class: 'field-hint' }, d.by_gateway ? 'It goes out at this time once you approve it. Empty means right after your yes.' : 'Only a reminder for you. You post this one by hand.'))
              : null,
            isMail ? el('p', { class: 'field-hint' }, detail.career ? 'Your name is added below this text.' : 'Your signature, the stop line and your postal address are added below this text.') : null,
          ),
        ],
        [cancel, save],
      );
    }

    function openDraftDrawer(d: DraftView, alert = ''): void {
      const state = draftState(d);
      const isPost = d.kind === 'post';
      const body: Child[] = [];
      if (alert) body.push(el('div', { class: 'notice notice--bad', role: 'alert' }, alert));

      if (d.status === 'unsure') {
        body.push(
          el(
            'div',
            { class: 'notice notice--warn' },
            el(
              'div',
              undefined,
              el('strong', undefined, d.kind === 'post' ? 'Nobody knows if this one is out.' : 'Nobody knows if this one arrived.'),
              el('p', undefined, `${d.send_error || ''} ${d.kind === 'post' ? 'Look at the account itself. It is never posted again by itself.' : 'Look in the Sent folder of your mailbox. It is never sent again by itself.'}`),
              d.is_sample
                ? null
                : el(
                    'div',
                    { class: 'drawer__actions' },
                    el('button', { type: 'button', class: 'btn btn--sm', onClick: () => void decideDraft(d, '/arrived', { arrived: true }, () => 'Saved.') }, d.kind === 'post' ? 'It is out' : 'It arrived'),
                    el('button', { type: 'button', class: 'btn btn--sm', onClick: () => void decideDraft(d, '/arrived', { arrived: false }, () => 'Back to waiting.') }, d.kind === 'post' ? 'It is not out' : 'It did not arrive'),
                  ),
            ),
          ),
        );
      } else if (d.send_error) {
        body.push(el('div', { class: 'notice notice--warn' }, d.send_error));
      }

      const open = d.status === 'waiting';
      if (open && d.problem) {
        body.push(
          el(
            'div',
            { class: 'notice notice--warn' },
            el(
              'span',
              undefined,
              `${d.problem.text} `,
              d.problem.setup_field ? el('a', { class: 'link--inline', href: d.problem.setup_field === 'owner_name' ? '#settings' : `#start/${id}/${d.problem.setup_field}` }, 'Add it now') : null,
            ),
          ),
        );
      }
      if (open && d.flags.length) {
        body.push(
          el('div', { class: 'notice notice--warn' }, el('div', undefined, el('strong', undefined, 'Check this first'), el('ul', { class: 'flag-list' }, ...d.flags.map((f) => el('li', undefined, f))))),
        );
      }

      body.push(
        el(
          'dl',
          { class: 'facts' },
          fact('Status', el('span', { class: `pill ${state.pill}` }, state.label)),
          fact('To', d.recipient),
          fact(isPost ? 'Account' : 'From', isPost ? platformName(d.account) : d.account),
          fact(isPost ? 'Title' : 'Subject', d.subject),
          isPost ? null : fact('Kind', d.step ? STEP_LABEL[d.step] : KIND_LABEL[d.kind] || d.kind),
          isPost && !d.sent_at ? fact('Planned for', d.planned_at ? plannedText(d.planned_at) : 'Right after your yes') : null,
          fact(isPost ? 'Posted' : 'Sent', d.sent_at ? fmtDateTime(d.sent_at) : null),
        ),
        el('h3', undefined, !d.handled ? 'Draft text' : !open ? 'The text' : d.kind === 'message' || isForm(d) ? 'The text to paste' : 'Exactly what leaves'),
        el('div', { class: 'mail-text' }, d.final_text),
      );
      if (d.previous && open) {
        body.push(
          el('h3', undefined, 'What changed'),
          d.previous.note ? el('p', { class: 'muted' }, `Your note: ${d.previous.note}`) : null,
          d.previous.subject && d.previous.subject !== d.subject ? el('p', { class: 'muted' }, `Old subject: ${d.previous.subject}`) : null,
          wordDiff(d.previous.body, d.body),
        );
      }
      if (d.notes) body.push(el('h3', undefined, 'Notes for you'), renderProse(d.notes));
      if (Array.isArray(d.sources) && d.sources.length) {
        const list = el('ul', { class: 'proof-list' });
        for (const src of d.sources) {
          const href = safeHttps(src.url);
          list.append(
            el(
              'li',
              undefined,
              href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, href) : el('span', undefined, src.label || String(src.url || '')),
              src.note ? el('div', { class: 'muted' }, src.note) : null,
            ),
          );
        }
        body.push(el('h3', undefined, 'Where each fact came from'), list);
      }

      const copyBtn = (cls: string): HTMLElement =>
        el('button', { type: 'button', class: cls, onClick: () => copyText(d.final_text, isPost ? 'Copied. Paste it, post it, then press "I posted it".' : 'Copied. Paste it, send it, then press "I sent it".') }, 'Copy text');
      const foot: Child[] = [];
      const shot = isPost ? detail.extra_items.find((s) => s.post_id === d.target_id && s.status === 'wanted') : undefined;
      if (shot && (open || d.status === 'approved')) {
        body.splice(
          0,
          0,
          el('div', { class: 'notice notice--quiet' }, `This post wants a ${String(shot.media)}: ${String(shot.title)}. ${d.by_gateway ? 'What goes out by itself is text only. For a picture, copy the text and post it by hand.' : 'Add it when you post.'}`),
        );
      }
      if (!d.handled) {
        foot.push(copyBtn('btn btn--primary'));
      } else if (d.status === 'approved') {
        body.unshift(el('div', { class: 'notice notice--quiet' }, `You approved this text. It goes out ${d.planned_at ? plannedText(d.planned_at) : 'in a moment'}. Until then you can take it back.`));
        foot.push(el('span'), el('button', { type: 'button', class: 'btn', onClick: () => void decideDraft(d, '/take-back', {}, () => 'Taken back. It waits for you again.') }, 'Take it back'));
      } else if (open && d.is_sample) {
        foot.push(el('span', { class: 'muted' }, 'Sample data. It can never be sent.'), copyBtn('btn'));
      } else if (open) {
        const form = isForm(d);
        const byHand = form || d.kind === 'message' || (isPost ? !d.by_gateway : !detail.gateway_configured);
        if (form) {
          body.unshift(el('div', { class: 'notice notice--quiet' }, 'This goes on the form. Copy it, submit the form yourself, then press "I applied" on the job.'));
        } else if (isPost && byHand) {
          body.unshift(el('div', { class: 'notice notice--quiet' }, 'You post to this account by hand. Copy the text, post it, then press "I posted it".'));
        } else if (byHand && d.kind !== 'message') {
          body.unshift(
            el('div', { class: 'notice notice--quiet' }, 'No sending gateway is connected. Copy the text, send it from your own mailbox, then press "I sent it".'),
          );
        }
        foot.push(
          sureButton('Drop', 'Really drop it?', () => decideDraft(d, '/drop', {}, () => 'Dropped.')),
          el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openDraftForm(d, 'back') }, 'Send back'),
          el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openDraftForm(d, 'edit') }, 'Edit'),
        );
        if (form) {
          foot.push(el('button', { type: 'button', class: 'btn btn--primary', onClick: () => copyText(d.final_text, 'Copied. Paste it into the form.') }, 'Copy text'));
        } else if (byHand) {
          foot.push(
            copyBtn('btn btn--sm'),
            el('button', { type: 'button', class: 'btn btn--primary', onClick: () => void decideDraft(d, '/sent-by-hand', { fingerprint: d.fingerprint }, () => (isPost ? 'Saved as posted.' : 'Saved. Follow-ups count from today.')) }, isPost ? 'I posted it' : 'I sent it'),
          );
        } else {
          const later = isPost && d.planned_at !== null && new Date(d.planned_at).getTime() > Date.now();
          const go = el(
            'button',
            {
              type: 'button',
              class: 'btn btn--primary',
              disabled: !d.can_approve,
              onClick: () => {
                go.disabled = true;
                go.textContent = later ? 'Approving...' : 'Sending...';
                void decideDraft(d, '/approve', { fingerprint: d.fingerprint }, (now) =>
                  now.status === 'approved' && now.planned_at ? `Approved. It goes out ${plannedText(now.planned_at)}.` : now.status === 'sent' ? (isPost ? 'Posted.' : 'Sent.') : now.status === 'unsure' ? 'We do not know if it arrived. Please check.' : 'Not sent. See why in the draft.',
                );
              },
            },
            later ? 'Approve' : isPost ? 'Approve and post now' : 'Approve and send',
          );
          foot.push(go);
        }
      }
      openDrawer(draftTitle(d), body, foot);
    }

    /* Outreach: companies, answers, numbers */

    const COMPANY_STATUS: Record<string, { label: string; pill: string }> = {
      to_contact: { label: 'New', pill: 'pill--idle' },
      sent: { label: 'Written to', pill: 'pill--wait' },
      replied: { label: 'Answered', pill: 'pill--active' },
      call: { label: 'Call', pill: 'pill--active' },
      won: { label: 'Won', pill: 'pill--active' },
      closed: { label: 'Closed', pill: 'pill--idle' },
    };
    const REASON_LABEL: Record<string, string> = { complaint: 'Public complaint', broken: 'Something broken', funding: 'New funding', change: 'A change' };
    const MAIL_LABEL: Record<string, string> = {
      reply: 'Answer', stop: 'Asked to stop', unclear: 'Not clear', out_of_office: 'Out of office', bounce: 'Bounced', other: 'Automatic message',
    };

    async function companyAct(companyId: unknown, path: string, body: Record<string, unknown>, said: string): Promise<void> {
      try {
        await apiFetch(`/api/outreach/companies${companyId === null ? '' : `/${String(companyId)}`}${path}`, { method: 'POST', body });
        if (drawer.open) drawer.close();
        showToast(said);
        await refreshWaiting();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'That did not work.', true);
      }
    }

    function openCompanyDrawer(c: Record<string, unknown>): void {
      const state = COMPANY_STATUS[String(c.status)] || { label: String(c.status), pill: 'pill--idle' };
      const site = safeHttps(c.url);
      const reasonLink = safeHttps(c.reason_url);
      const mails = (detail.outreach?.mail || []).filter((m) => m.outreach_id === c.id);
      const theirDrafts = detail.drafts.filter((d) => d.target_id === c.id && d.handled);
      const link = (href: string): HTMLElement => el('a', { class: 'link--inline', href, target: '_blank', rel: 'noopener noreferrer' }, href.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''));
      const body: Child[] = [
        el(
          'dl',
          { class: 'facts' },
          fact('Status', el('span', { class: `pill ${state.pill}` }, c.stopped ? 'Closed for good' : state.label)),
          fact('Person', [c.contact, c.contact_role].filter(Boolean).map(String).join(', ')),
          fact('Email', c.email ? `${String(c.email)}${c.bounced ? ' (bounced)' : ''}` : 'None published. Use LinkedIn or their form.'),
          fact('Website', site ? link(site) : null),
          fact('Country', c.country ? String(c.country) : null),
          fact('Next', c.next_step ? String(c.next_step) : null),
          fact('Follow-ups sent', c.sent_on ? `${String(c.follow_up_count)} of 3` : null),
          fact('Next follow-up', c.due_at ? fmtDate(String(c.due_at)) : null),
        ),
      ];
      if (c.reason) {
        body.push(
          el('h3', undefined, `Reason to write: ${REASON_LABEL[String(c.reason_kind)] || 'noted'}${c.reason_on ? `, ${fmtDate(String(c.reason_on))}` : ''}`),
          el('p', undefined, String(c.reason)),
          c.reason_quote ? el('blockquote', { class: 'quote' }, String(c.reason_quote)) : null,
          reasonLink ? el('p', undefined, link(reasonLink)) : null,
        );
      }
      if (c.notes) body.push(el('h3', undefined, 'Notes'), renderProse(String(c.notes)));
      if (mails.length) {
        body.push(el('h3', undefined, 'What they wrote'));
        for (const m of mails) {
          body.push(el('div', { class: 'mail-in' }, el('div', { class: 'muted' }, `${MAIL_LABEL[m.kind] || m.kind} · ${m.sender} · ${fmtDateTime(m.received_at)}`), el('div', { class: 'mail-text' }, m.body)));
        }
      }
      if (theirDrafts.length) {
        body.push(el('h3', undefined, 'Messages'), draftRows(theirDrafts));
      }

      const foot: Child[] = [];
      const active = !c.is_sample && !c.stopped;
      if (active && c.hold) {
        foot.push(...holdButtons(c));
      } else if (active) {
        foot.push(sureButton('Never write again', 'Close them for good?', () => companyAct(c.id, '', { action: 'stop' }, 'Closed for good.')));
        if (c.status !== 'closed') foot.push(el('button', { type: 'button', class: 'btn btn--sm', onClick: () => void companyAct(c.id, '', { action: 'close' }, 'Closed.') }, 'Close company'));
        if (c.status === 'to_contact' && !theirDrafts.some((d) => ['waiting', 'returned', 'sending', 'unsure'].includes(d.status))) {
          foot.push(el('button', { type: 'button', class: 'btn btn--primary', onClick: () => void companyAct(c.id, '/write', {}, 'On it. The draft comes in here.') }, 'Write to them'));
        }
        if (c.sent_on) {
          foot.push(el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openAnsweredForm(c) }, 'They answered'));
          if (c.status !== 'call' && c.status !== 'won') foot.push(el('button', { type: 'button', class: 'btn btn--sm', onClick: () => void companyAct(c.id, '', { action: 'call' }, 'Saved as a call.') }, 'Call'));
          if (c.status !== 'won') foot.push(el('button', { type: 'button', class: 'btn btn--sm', onClick: () => void companyAct(c.id, '', { action: 'won' }, 'Nice. Saved as won.') }, 'Won'));
        }
      }
      openDrawer(String(c.company), body, foot);
    }

    function openAnsweredForm(c: Record<string, unknown>): void {
      const text = el('textarea', { id: 'answer-text', rows: '6', maxlength: '8000', placeholder: 'Paste what they wrote. You can also leave this empty.' });
      openDrawer(
        `${String(c.company)} answered`,
        [el('label', { for: 'answer-text' }, 'Their answer'), text, el('p', { class: 'field-hint' }, 'Follow-ups stop. With their words, the next run writes an answer for you to approve.')],
        [
          el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openCompanyDrawer(c) }, 'Cancel'),
          el('button', { type: 'button', class: 'btn btn--primary', onClick: () => void companyAct(c.id, '', { action: 'replied', text: text.value }, 'Saved.') }, 'Save'),
        ],
      );
    }

    function holdButtons(c: Record<string, unknown>): HTMLElement[] {
      return [
        el('button', { type: 'button', class: 'btn btn--sm', onClick: () => void companyAct(c.id, '', { action: 'stop' }, 'Closed for good.') }, 'Yes, never write again'),
        el('button', { type: 'button', class: 'btn btn--sm', onClick: () => void companyAct(c.id, '', { action: 'not_a_stop' }, 'Good. It will be answered.') }, 'No, it is a normal answer'),
      ];
    }

    function draftRows(list: DraftView[]): HTMLElement {
      const rows = el('ul', { class: 'rows' });
      for (const d of list) {
        const state = draftState(d);
        const c = detail.work_items.find((i) => d.handled && i.id === d.target_id);
        const about = (d.kind === 'post' ? [platformName(d.account), d.planned_at && OPEN_DRAFT.includes(d.status) ? plannedText(d.planned_at) : ''] : [c ? String(c.company) : d.recipient || d.account, d.step ? STEP_LABEL[d.step] : '']).filter(Boolean).join(' · ');
        rows.append(
          el(
            'li',
            undefined,
            el(
              'button',
              { type: 'button', class: 'row', onClick: () => openDraftDrawer(d) },
              el(
                'div',
                { class: 'row__main' },
                el(
                  'strong',
                  undefined,
                  draftTitle(d),
                  samplePill(d.is_sample),
                  d.status === 'waiting' && d.flags.length ? el('span', { class: 'pill pill--warn' }, d.flags.length === 1 ? '1 thing to check' : `${d.flags.length} things to check`) : null,
                ),
                el('span', { class: 'row__sub' }, about || d.body.slice(0, 110)),
              ),
              el('div', { class: 'row__side' }, el('span', { class: `pill ${state.pill}` }, state.label), el('div', undefined, fmtDate(d.updated_at))),
            ),
          ),
        );
      }
      return rows;
    }

    function numbersCard(page: OutreachPage): HTMLElement {
      const n = page.numbers;
      const tile = (label: string, key: string, rate: number | null = null): HTMLElement =>
        el(
          'div',
          { class: 'num' },
          el('span', { class: 'num__label' }, label),
          el('strong', undefined, n.total[key]),
          el('span', { class: 'muted' }, `${n.week[key]} this week${rate === null ? '' : ` · ${rate}%`}`),
        );
      const reasons = n.by_reason.map((r) =>
        el('li', undefined, el('span', undefined, REASON_LABEL[r.reason] || r.reason), el('span', { class: 'muted' }, `${r.sent} written to, ${r.replies} answered`)),
      );
      const missing = n.reply_rate === null
        ? `Percentages show from ${n.needed_for_percent} first messages on. Below that they mean little.`
        : `${n.total.stopped} asked to stop, ${n.total.bounced} bounced.`;
      return el(
        'div',
        { class: 'card' },
        el('h2', undefined, 'Numbers', page.numbers_are_sample ? ' ' : null, samplePill(page.numbers_are_sample)),
        el(
          'div',
          { class: 'nums' },
          tile('First messages', 'first'),
          tile('Follow-ups', 'followups'),
          tile('Answered', 'replies', n.reply_rate),
          tile('Calls', 'calls', n.call_rate),
          tile('Won', 'won'),
        ),
        reasons.length ? el('ul', { class: 'reason-list' }, ...reasons) : null,
        el('p', { class: 'muted' }, missing),
      );
    }

    function openAddCompany(): void {
      const name = el('input', { id: 'co-name', type: 'text', maxlength: '120' });
      const url = el('input', { id: 'co-url', type: 'url', maxlength: '500', placeholder: 'https://' });
      const contact = el('input', { id: 'co-contact', type: 'text', maxlength: '120' });
      const email = el('input', { id: 'co-email', type: 'email', maxlength: '320' });
      const notes = el('textarea', { id: 'co-notes', rows: '3', maxlength: '1000' });
      const row = (label: string, input: HTMLElement): HTMLElement => el('div', undefined, el('label', { for: input.id }, label), input);
      openDrawer(
        'Add a company',
        [
          el(
            'div',
            { class: 'form-stack' },
            row('Company', name),
            row('Website (optional)', url),
            row('Person (optional)', contact),
            row('Their email (optional)', email),
            row('Why them? (optional)', notes),
          ),
        ],
        [
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn--primary',
              onClick: () => void companyAct(null, '', { company: name.value, url: url.value.trim(), contact: contact.value.trim(), email: email.value.trim(), notes: notes.value.trim() }, 'Added. Press Write to them when you are ready.'),
            },
            'Add',
          ),
        ],
      );
      name.focus();
    }

    // While a run works, the page looks again by itself and shows what came out.
    function busyNotice(host: HTMLElement): boolean {
      const isBusy = (d: EmployeeDetail): boolean => d.chats.some((c) => !c.is_sample && (c.status === 'working' || c.status === 'queued'));
      if (isBusy(detail)) {
        host.append(
          el('div', { class: 'notice notice--quiet' }, el('span', undefined, 'Working right now. What comes out of it shows up here.'), el('a', { class: 'link--inline', href: `#employee/${id}/chats` }, 'Follow along')),
        );
        const myGen = pollGen;
        const lookAgain = (): void => {
          pollTimer = window.setTimeout(async () => {
            const now = drawer.open ? null : await apiFetch<EmployeeDetail>(`/api/employees/${encodeURIComponent(id)}`).catch(() => null);
            if (myGen !== pollGen) return;
            if (now && !isBusy(now) && !drawer.open) void refreshWaiting();
            else lookAgain();
          }, 4000);
        };
        lookAgain();
      }
      return isBusy(detail);
    }

    function mailboxText(box: OutreachPage['mailbox']): string {
      return !box.connected
        ? 'No mailbox is connected, so you tell it when someone answers.'
        : box.error
          ? `The mailbox could not be read. ${box.error}`
          : box.checked_at
            ? `Mailbox read ${fmtDateTime(box.checked_at)}.`
            : 'The mailbox is read once an hour.';
    }

    function checkMailButton(path: string): HTMLButtonElement {
      const checkBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--sm',
          onClick: async () => {
            checkBtn.disabled = true;
            try {
              const res = await apiFetch<{ ok: boolean; found?: number; reason?: string }>(path, { method: 'POST', body: {} });
              showToast(res.ok ? (res.found ? `${res.found} new.` : 'No new answers.') : res.reason || 'Could not read the mailbox.', !res.ok);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not read the mailbox.', true);
            }
            await refreshWaiting();
          },
        },
        'Check mail now',
      );
      return checkBtn;
    }

    /* Career: the resume, applications, jobs */

    const JOB_STATUS: Record<string, { label: string; pill: string }> = {
      saved: { label: 'Saved', pill: 'pill--idle' },
      applied: { label: 'Applied', pill: 'pill--wait' },
      interview: { label: 'Interview', pill: 'pill--active' },
      offer: { label: 'Offer', pill: 'pill--active' },
      rejected: { label: 'They said no', pill: 'pill--idle' },
      withdrawn: { label: 'Not for you', pill: 'pill--idle' },
    };
    const PART_LABEL: Record<string, string> = { resume: 'Match with your resume', role: 'The role', pay: 'Pay', warnings: 'Warning signs', culture: 'Culture' };
    const JOB_MAIL_LABEL: Record<string, string> = { mail: 'They wrote', notice: 'Automatic message', out_of_office: 'Out of office', bounce: 'Bounced' };
    const SECTION_LABEL: Record<string, string> = { job: 'Job', project: 'Project', education: 'Education', skills: 'Skills', other: 'Other' };

    const jobState = (job: Record<string, unknown>): { label: string; pill: string } =>
      job.status === 'saved' && job.prepared_at ? { label: 'Ready to check', pill: 'pill--wait' } : JOB_STATUS[String(job.status)] || { label: String(job.status), pill: 'pill--idle' };

    function outLink(href: string, label: string): HTMLElement {
      return el('a', { class: 'link--inline', href, target: '_blank', rel: 'noopener noreferrer' }, label);
    }

    // One change on the career side. The page is drawn again after it.
    async function careerAct(path: string, body: Record<string, unknown> | null, said: string, method = 'POST'): Promise<boolean> {
      try {
        await apiFetch(`/api/jobs/${path}`, { method, ...(body ? { body } : {}) });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'That did not work.', true);
        return false;
      }
      if (drawer.open) drawer.close();
      showToast(said);
      await refreshWaiting();
      return true;
    }

    // Buttons that start something wait for the answer, so a double click cannot start it twice.
    function actButton(label: string, cls: string, act: () => Promise<boolean>): HTMLButtonElement {
      const btn = el(
        'button',
        {
          type: 'button',
          class: cls,
          onClick: async () => {
            btn.disabled = true;
            if (!(await act())) btn.disabled = false;
          },
        },
        label,
      );
      return btn;
    }

    function entryList(entries: ResumeEntry[]): HTMLElement {
      return el(
        'div',
        { class: 'entries' },
        ...entries.map((e) =>
          el(
            'div',
            undefined,
            el('strong', undefined, [e.title, e.company].filter(Boolean).join(', ')),
            el('span', { class: 'row__sub' }, [SECTION_LABEL[e.section], e.place, e.dates].filter(Boolean).join(' · ')),
            el('ul', undefined, ...e.lines.map((l) => el('li', undefined, l.text))),
          ),
        ),
      );
    }

    function openResumeForm(resume: Resume): void {
      if (resume.is_sample) {
        openDrawer('Your resume, line by line', [el('p', { class: 'muted' }, 'Sample data. Upload your own resume to replace it.'), entryList(resume.entries)]);
        return;
      }
      const h = resume.header;
      const input = (name: string, value: string | null | undefined, max: number): HTMLInputElement => el('input', { id: `rs-${name}`, type: 'text', value: value || '', maxlength: String(max) });
      const row = (label: string, field: HTMLElement): HTMLElement => el('div', undefined, el('label', { for: field.id }, label), field);
      const name = input('name', h.name, 120);
      const email = input('email', h.email, 320);
      const phone = input('phone', h.phone, 60);
      const place = input('place', h.place, 120);
      const links = input('links', (h.links || []).join(', '), 1200);

      let serial = 0;
      const forms: Array<{ node: HTMLElement; read: () => ResumeEntry }> = [];
      const list = el('div', { class: 'entry-forms' });
      const addEntry = (e: ResumeEntry): void => {
        const n = ++serial;
        const section = el('select', { id: `rs-section-${n}` }, ...Object.entries(SECTION_LABEL).map(([k, label]) => el('option', { value: k, selected: k === e.section }, label)));
        const title = input(`title-${n}`, e.title, 160);
        const company = input(`company-${n}`, e.company, 160);
        const where = input(`place-${n}`, e.place, 120);
        const dates = input(`dates-${n}`, e.dates, 80);
        const lines = el('textarea', { id: `rs-lines-${n}`, rows: String(Math.min(12, Math.max(3, e.lines.length * 2))), maxlength: '20000' });
        lines.value = e.lines.map((l) => l.text).join('\n');
        const form = {
          node: el(
            'fieldset',
            { class: 'entry-form' },
            el('legend', { class: 'visually-hidden' }, e.title || 'New entry'),
            el('div', { class: 'form-2' }, row('Kind', section), row('Title', title), row('Company or school', company), row('Place', where), row('Dates', dates)),
            row('Lines, one on each line', lines),
            el('div', undefined, el('button', { type: 'button', class: 'btn btn--danger btn--sm', onClick: () => { forms.splice(forms.indexOf(form), 1); form.node.remove(); } }, 'Remove this entry')),
          ),
          read: (): ResumeEntry => ({
            section: section.value, title: title.value, company: company.value, place: where.value, dates: dates.value,
            lines: lines.value.split('\n').filter((l) => l.trim()).map((text) => ({ text })),
          }),
        };
        forms.push(form);
        list.append(form.node);
      };
      resume.entries.forEach(addEntry);

      openDrawer(
        resume.status === 'approved' ? 'Your resume, line by line' : 'Check every line',
        [
          el('div', { class: 'notice notice--quiet' }, 'Only what stands here can ever be claimed in your name. Fix what is wrong, add what is missing, take out what you would not say in an interview.'),
          el('div', { class: 'form-2' }, row('Name', name), row('Email', email), row('Phone', phone), row('Place', place), row('Links, with a comma between them', links)),
          list,
          el('div', undefined, el('button', { type: 'button', class: 'btn btn--sm', onClick: () => addEntry({ section: 'job', title: '', company: '', place: '', dates: '', lines: [] }) }, 'Add an entry')),
        ],
        [
          el('span', { class: 'muted' }, 'You say these lines are true.'),
          actButton(resume.status === 'approved' ? 'Save the lines' : 'Approve the lines', 'btn btn--primary', () =>
            careerAct(
              'resume',
              {
                id: resume.id,
                header: { name: name.value, email: email.value, phone: phone.value, place: place.value, links: links.value.split(',').map((l) => l.trim()).filter(Boolean) },
                entries: forms.map((f) => f.read()),
              },
              'Saved. Every application is held against these lines.',
              'PUT',
            ),
          ),
        ],
      );
    }

    function openPasteForm(): void {
      const text = el('textarea', { id: 'resume-text', rows: '16', maxlength: '60000' });
      openDrawer(
        'Paste your resume',
        [el('label', { for: 'resume-text' }, 'The whole text'), text, el('p', { class: 'field-hint' }, 'Claude sorts it into lines and changes nothing. You check them before anything is used.')],
        [el('span'), actButton('Read it', 'btn btn--primary', () => careerAct('resume', { text: text.value }, 'Reading it now. The lines come in here.'))],
      );
      text.focus();
    }

    function uploadButton(label: string, cls: string): HTMLElement {
      const file = el('input', {
        type: 'file',
        accept: 'application/pdf,.pdf',
        class: 'visually-hidden',
        onChange: () => {
          const chosen = file.files?.[0];
          file.value = '';
          if (!chosen) return;
          if (chosen.size > 5 * 1024 * 1024) {
            showToast('The file is larger than 5 MB.', true);
            return;
          }
          const reader = new FileReader();
          reader.onerror = () => showToast('Your browser could not read that file.', true);
          reader.onload = () => void careerAct('resume', { file_name: chosen.name, data: String(reader.result).split(',')[1] || '' }, 'Reading it now. The lines come in here.');
          reader.readAsDataURL(chosen);
        },
      });
      return el('label', { class: `${cls} btn--file` }, label, file);
    }

    function resumeCard(page: CareerPage, busy: boolean): HTMLElement {
      const { approved, open } = page.resume;
      const paste = el('button', { type: 'button', class: 'btn btn--sm', onClick: openPasteForm }, 'Paste text');
      const remove = sureButton('Remove', 'Really delete it?', async () => {
        await careerAct('resume', null, 'Your resume is deleted.', 'DELETE');
      });
      const count = (r: Resume): number => r.entries.reduce((n, e) => n + e.lines.length, 0);
      const card = el('div', { class: 'card' }, el('h2', undefined, 'Your resume', approved?.is_sample || open?.is_sample ? ' ' : null, samplePill(Boolean(approved?.is_sample || open?.is_sample))));
      if (open?.status === 'review') {
        card.append(
          el(
            'div',
            { class: 'notice notice--warn' },
            el('span', undefined, el('strong', undefined, `${count(open)} lines wait for your check.`), ' Nothing is claimed from them before that.'),
            el('button', { type: 'button', class: 'btn btn--primary btn--sm', onClick: () => openResumeForm(open) }, 'Check the lines'),
          ),
        );
      } else if (open) {
        card.append(
          busy
            ? el('div', { class: 'notice notice--quiet' }, `Reading ${open.file_name} now. This takes a minute.`)
            : el(
                'div',
                { class: 'notice notice--warn' },
                el('span', undefined, `${open.file_name} was not read to the end.`),
                actButton('Read it again', 'btn btn--sm', () => careerAct('resume/read', {}, 'Reading it again.')),
              ),
        );
      }
      if (approved) {
        card.append(
          el('p', undefined, `${count(approved)} approved lines from ${approved.file_name}${approved.approved_at ? `, checked ${fmtDate(approved.approved_at)}` : ''}. Every number and tool in an application is held against them.`),
          el(
            'div',
            { class: 'head__actions card__actions' },
            el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openResumeForm(approved) }, approved.is_sample ? 'See the lines' : 'See or change the lines'),
            uploadButton(approved.is_sample ? 'Upload yours' : 'Upload a new one', 'btn btn--sm'),
            paste,
            approved.is_sample ? null : remove,
          ),
        );
      } else {
        card.append(
          open ? '' : el('p', undefined, 'Start here. Upload it once as a PDF, check the lines, and every application is built from them. The file stays in your own database. Claude reads it once.'),
          el('div', { class: 'head__actions card__actions' }, uploadButton(open ? 'Upload another' : 'Upload a PDF', open ? 'btn btn--sm' : 'btn btn--primary btn--sm'), paste, open && !open.is_sample ? remove : null),
        );
      }
      return card;
    }

    function openPrepareForm(job: Record<string, unknown>): void {
      const first = !job.prepared_at;
      const questions = el('textarea', { id: 'job-questions', rows: '8', maxlength: '6000', placeholder: 'One question on each line, as the form writes them.' });
      const note = el('textarea', { id: 'job-note', rows: '3', maxlength: '1500' });
      openDrawer(
        first ? `Prepare ${String(job.company)}` : `More for ${String(job.company)}`,
        [
          el('p', undefined, first ? 'You get a fitted resume as PDF and a letter. Paste the questions of the form too, if it has any.' : 'Paste questions from the form, or say what should change.'),
          el('div', { class: 'form-stack' },
            el('div', undefined, el('label', { for: 'job-questions' }, 'Questions on the form (optional)'), questions),
            el('div', undefined, el('label', { for: 'job-note' }, 'Your note (optional)'), note)),
          el('p', { class: 'field-hint' }, 'What only you can know comes back as "Your call".'),
        ],
        [
          el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openJobDrawer(job) }, 'Back'),
          actButton('Prepare it', 'btn btn--primary', () => careerAct(`${String(job.id)}/prepare`, { questions: questions.value, note: note.value }, 'On it. Everything comes in here.')),
        ],
      );
    }

    function openJobNote(job: Record<string, unknown>): void {
      const note = el('textarea', { id: 'job-own-note', rows: '5', maxlength: '2000' });
      note.value = String(job.notes || '');
      openDrawer(
        `Your note on ${String(job.company)}`,
        [el('label', { for: 'job-own-note' }, 'Note'), note, el('p', { class: 'field-hint' }, 'It is read before anything is written for this job.')],
        [
          el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openJobDrawer(job) }, 'Back'),
          actButton('Save', 'btn btn--primary', () => careerAct(String(job.id), { action: 'note', note: note.value }, 'Saved.')),
        ],
      );
    }

    function openJobDrawer(job: Record<string, unknown>): void {
      const page = detail.career as CareerPage;
      const state = jobState(job);
      const link = safeHttps(job.url);
      const fitted = page.resumes.find((r) => r.job_id === job.id);
      const mails = page.mail.filter((m) => m.job_id === job.id);
      const texts = detail.drafts.filter((d) => d.handled && d.target_id === job.id);
      const current = texts.filter((d) => d.status !== 'dropped');
      const body: Child[] = [
        el(
          'dl',
          { class: 'facts' },
          fact('Status', el('span', { class: `pill ${state.pill}` }, state.label)),
          fact('Score', job.score === null ? null : `${Number(job.score).toFixed(1)} of 5`),
          fact('Place', job.place ? String(job.place) : 'The post does not say'),
          fact('Pay', job.pay ? String(job.pay) : 'The post does not say'),
          fact('Posted', job.posted_on ? fmtDate(String(job.posted_on)) : null),
          fact('Post', link ? outLink(link, job.source ? `Open it on ${String(job.source)}` : 'Open the post') : null),
          fact('Contact', [job.contact, job.contact_role, job.email].filter(Boolean).map(String).join(', ')),
          fact('Applied', job.sent_on ? fmtDate(String(job.sent_on)) : null),
          fact('Follow-ups sent', job.status === 'applied' ? `${String(job.follow_up_count)} of ${page.limits.follow_ups}` : null),
          fact('Next follow-up', job.due_at ? fmtDate(String(job.due_at)) : null),
          fact('Next', job.next_step ? String(job.next_step) : null),
        ),
      ];
      if (fitted || current.length) {
        body.push(el('h3', undefined, 'Your application'));
        if (fitted) {
          body.push(
            el(
              'div',
              { class: 'mail-in' },
              el('strong', undefined, fitted.headline),
              el('p', undefined, fitted.summary),
              el('div', { class: 'head__actions' }, el('a', { class: 'btn btn--sm', href: `/api/jobs/${String(job.id)}/resume`, download: fitted.file_name }, 'Download the resume')),
              el('details', undefined, el('summary', undefined, `The ${fitted.lines.reduce((n, e) => n + e.lines.length, 0)} lines in it`), entryList(fitted.lines)),
            ),
          );
        }
        if (current.length) body.push(draftRows(current));
      }
      if (mails.length) {
        body.push(el('h3', undefined, 'What they wrote'));
        for (const m of mails) {
          body.push(el('div', { class: 'mail-in' }, el('div', { class: 'muted' }, `${JOB_MAIL_LABEL[m.kind] || m.kind} · ${m.sender} · ${fmtDateTime(m.received_at)}`), el('div', { class: 'mail-text' }, m.body)));
        }
      }
      if (job.why) body.push(el('h3', undefined, 'Why it is here'), el('p', undefined, String(job.why)));
      if (job.gap) body.push(el('h3', undefined, 'The honest gap'), el('p', undefined, String(job.gap)));
      const parts = (job.score_parts || {}) as Record<string, { score: number; why: string } | undefined>;
      const scored = Object.keys(page.weights).filter((k) => parts[k]);
      if (scored.length) {
        body.push(
          el('h3', undefined, 'The score'),
          el(
            'ul',
            { class: 'reason-list score-list' },
            ...scored.map((k) =>
              el('li', undefined, el('span', undefined, el('strong', undefined, PART_LABEL[k] || k), el('span', { class: 'row__sub' }, parts[k]?.why)), el('span', { class: 'score' }, el('strong', undefined, parts[k]?.score), el('span', { class: 'muted' }, ` × ${page.weights[k]}%`))),
            ),
          ),
        );
      }
      if (job.notes) body.push(el('h3', undefined, 'Your note'), el('p', undefined, String(job.notes)));
      if (job.post_text) body.push(el('details', undefined, el('summary', undefined, 'The post as it was when it was saved'), el('div', { class: 'mail-text' }, String(job.post_text))));

      const foot: Child[] = [];
      const jobId = String(job.id);
      const move = (label: string, action: string, said: string, primary = false): HTMLElement =>
        actButton(label, primary ? 'btn btn--primary' : 'btn btn--sm', () => careerAct(jobId, { action }, said));
      if (job.is_sample) {
        foot.push(el('span', { class: 'muted' }, 'Sample data. Nothing can be done with it.'));
      } else {
        const status = String(job.status);
        if (status === 'saved') foot.push(sureButton('Not for me', 'Close it?', async () => { await careerAct(jobId, { action: 'withdrawn' }, 'Closed.'); }));
        if (status === 'applied' || status === 'interview' || status === 'offer') {
          foot.push(sureButton('I withdrew', 'Close it?', async () => { await careerAct(jobId, { action: 'withdrawn' }, 'Closed.'); }), move('They said no', 'rejected', 'Saved. On to the next one.'));
        }
        foot.push(el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openJobNote(job) }, job.notes ? 'Change the note' : 'Add a note'));
        if (status === 'saved') {
          foot.push(el('button', { type: 'button', class: job.prepared_at ? 'btn btn--sm' : 'btn btn--primary', onClick: () => openPrepareForm(job) }, job.prepared_at ? 'Form questions or changes' : 'Prepare it'));
          foot.push(move('I applied', 'applied', 'Good luck. Follow-ups count from today.', Boolean(job.prepared_at)));
        }
        if (status === 'applied') foot.push(move('Interview', 'interview', 'Nice. Saved as an interview.'));
        if (status === 'applied' || status === 'interview') foot.push(move('Offer', 'offer', 'Congratulations. Saved as an offer.'));
        if (status === 'interview') foot.push(actButton('Prepare for the interview', 'btn btn--primary', () => careerAct(`${jobId}/interview`, {}, 'On it. Look in Chats.')));
      }
      openDrawer(`${String(job.title)}, ${String(job.company)}`, body, foot);
    }

    function jobRows(jobs: Array<Record<string, unknown>>): HTMLElement {
      const list = el('ul', { class: 'rows' });
      for (const job of jobs) {
        const state = jobState(job);
        const unread = (detail.career as CareerPage).mail.some((m) => m.job_id === job.id && !m.handled);
        list.append(
          el(
            'li',
            undefined,
            el(
              'button',
              { type: 'button', class: 'row', onClick: () => openJobDrawer(job) },
              el(
                'div',
                { class: 'row__main' },
                el('strong', undefined, `${String(job.title)}, ${String(job.company)}`, samplePill(job.is_sample), unread ? el('span', { class: 'pill pill--warn' }, 'They wrote') : null),
                el('span', { class: 'row__sub' }, [job.place, job.pay].filter(Boolean).map(String).join(' · ') || 'Place and pay not said'),
                el('span', { class: 'row__sub' }, String(job.next_step || job.gap || '')),
              ),
              el(
                'div',
                { class: 'row__side' },
                el('span', { class: `pill ${state.pill}` }, state.label),
                el('div', undefined, job.due_at ? `Next ${fmtDate(String(job.due_at))}` : job.score === null ? fmtDate(String(job.updated_at)) : `Score ${Number(job.score).toFixed(1)}`),
              ),
            ),
          ),
        );
      }
      return list;
    }

    function drawCareer(host: HTMLElement, page: CareerPage): void {
      const busy = busyNotice(host);
      const jobs = detail.work_items;
      const toCheck = jobs.filter((j) => j.status === 'saved' && j.prepared_at);
      const live = jobs.filter((j) => (j.status === 'saved' && !j.prepared_at) || ['applied', 'interview', 'offer'].includes(String(j.status)));
      const closed = jobs.filter((j) => j.status === 'rejected' || j.status === 'withdrawn');
      const messages = detail.drafts.filter((d) => d.handled && !isForm(d) && OPEN_DRAFT.includes(d.status));
      const resume = resumeCard(page, busy);
      const resumeFirst = !page.resume.approved || Boolean(page.resume.open);
      if (resumeFirst) host.append(resume);
      if (toCheck.length || !resumeFirst) {
        host.append(
          el(
            'div',
            { class: 'card' },
            el('h2', undefined, 'Applications to check'),
            toCheck.length
              ? el('p', { class: 'muted' }, `Read it, submit the form yourself, then press "I applied". ${page.limits.waiting} can wait at once.`)
              : el('p', { class: 'empty' }, 'Nothing waits for you.'),
            toCheck.length ? jobRows(toCheck) : null,
          ),
        );
      }
      if (messages.length) host.append(el('div', { class: 'card' }, el('h2', undefined, 'Messages waiting on you'), draftRows(messages)));
      host.append(
        el(
          'div',
          { class: 'card' },
          el('div', { class: 'card__head' }, el('h2', undefined, 'Jobs'), page.mailbox.connected ? checkMailButton('/api/jobs/check-mail') : null),
          el('p', { class: page.mailbox.error ? 'error' : 'muted' }, mailboxText(page.mailbox)),
          live.length ? jobRows(live) : el('p', { class: 'empty' }, 'No jobs yet. Switch on the routine that looks for them, or paste the link of a post in the chat.'),
        ),
      );
      if (!resumeFirst) host.append(resume);
      if (closed.length) host.append(el('details', { class: 'card fold' }, el('summary', undefined, `Closed (${closed.length})`), jobRows(closed)));

      // Direct links such as #employee/career/waiting/job, for a look and for screenshots.
      const letter = detail.drafts.find((d) => d.kind === 'letter' && d.status === 'waiting');
      if (requestedSub === 'job' && (toCheck[0] || live[0])) openJobDrawer(toCheck[0] || live[0]);
      else if (requestedSub === 'letter' && letter) openDraftDrawer(letter);
      else if (requestedSub === 'lines' && (page.resume.open || page.resume.approved)) openResumeForm((page.resume.open || page.resume.approved) as Resume);
    }

    /* Social: posts, photos, ideas, trends */

    const TOPIC_LABEL: Record<string, string> = { work: 'Real work', news: 'News or opinion', funny: 'Small moment', launch: 'Launch' };
    const TREND_LABEL: Record<string, string> = { creator: 'Creator', topic: 'Topic', script: 'Ready script' };
    const NUMBER_LABEL: Record<string, string> = { impressions: 'Views', likes: 'Likes', comments: 'Comments', shares: 'Shares' };

    async function socialAct(path: string, body: Record<string, unknown>, said: string): Promise<boolean> {
      try {
        await apiFetch(`/api/social/${path}`, { method: 'POST', body });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'That did not work.', true);
        return false;
      }
      if (drawer.open) drawer.close();
      showToast(said);
      await refreshWaiting();
      return true;
    }

    function socialRow(open: () => void, title: Child[], sub: string, side: Child[]): HTMLElement {
      return el(
        'li',
        undefined,
        el(
          'button',
          { type: 'button', class: 'row', onClick: open },
          el('div', { class: 'row__main' }, el('strong', undefined, ...title), el('span', { class: 'row__sub' }, sub)),
          el('div', { class: 'row__side' }, ...side),
        ),
      );
    }

    function openIdeaDrawer(p: Record<string, unknown>): void {
      const foot: Child[] = p.is_sample
        ? [el('span', { class: 'muted' }, 'Sample data.')]
        : [
            sureButton('Remove', 'Really remove it?', async () => { await socialAct(`posts/${String(p.id)}`, { action: 'remove' }, 'Removed.'); }),
            actButton('Write it', 'btn btn--primary', () => socialAct(`posts/${String(p.id)}/write`, {}, 'On it. The draft comes in here.')),
          ];
      openDrawer(
        String(p.title),
        [
          el('dl', { class: 'facts' }, fact('Account', p.platform ? platformName(p.platform) : 'Not picked yet'), fact('Kind', TOPIC_LABEL[String(p.topic)]), fact('From', p.added_by_owner ? 'You' : detail.display_name), fact('Saved', fmtDate(String(p.created_at)))),
          p.notes ? renderProse(String(p.notes)) : null,
        ],
        foot,
      );
    }

    function openAddIdea(page: SocialPage): void {
      const idea = el('textarea', { id: 'idea-text', rows: '5', maxlength: '2000', placeholder: 'What happened, and what did you think about it?' });
      const account = el('select', { id: 'idea-account' }, el('option', { value: '' }, 'You pick'), ...Object.entries(page.platforms).map(([key, item]) => el('option', { value: key }, item.label)));
      openDrawer(
        'Add an idea',
        [
          el('div', { class: 'form-stack' }, el('div', undefined, el('label', { for: 'idea-text' }, 'Your idea'), idea), el('div', undefined, el('label', { for: 'idea-account' }, 'Account'), account)),
          el('p', { class: 'field-hint' }, 'It is written up by itself, once, within a few minutes. You approve the draft.'),
        ],
        [el('span'), actButton('Save', 'btn btn--primary', () => socialAct('ideas', { idea: idea.value, platform: account.value || null }, 'Saved.'))],
      );
      idea.focus();
    }

    function openShotDrawer(s: Record<string, unknown>): void {
      const post = detail.work_items.find((p) => p.id === s.post_id);
      const move = (status: string, label: string, cls: string): HTMLElement => actButton(label, cls, () => socialAct(`shots/${String(s.id)}`, { status }, status === 'done' ? 'Nice. Saved.' : 'Skipped.'));
      openDrawer(
        String(s.title),
        [
          el('dl', { class: 'facts' }, fact('Kind', s.media === 'clip' ? 'Clip' : 'Photo'), fact('Length', s.seconds ? `${String(s.seconds)} seconds` : null), fact('Hold the phone', s.hold ? String(s.hold) : null), fact('For the post', post ? String(post.title) : null)),
          s.notes ? el('h3', undefined, 'What to show') : null,
          s.notes ? renderProse(String(s.notes)) : null,
        ],
        s.is_sample ? [el('span', { class: 'muted' }, 'Sample data.')] : [move('skipped', 'Skip it', 'btn btn--sm'), move('done', 'I have it', 'btn btn--primary')],
      );
    }

    function trendCard(t: SocialPage['trends'][number]): HTMLElement {
      const href = safeHttps(t.url);
      return el(
        'article',
        { class: 'trend' },
        el('div', { class: 'trend__head' }, el('strong', undefined, t.title, samplePill(t.is_sample)), el('span', { class: 'pill pill--idle' }, TREND_LABEL[t.kind] || t.kind)),
        t.numbers ? el('p', { class: 'muted' }, t.numbers) : null,
        el('p', undefined, el('b', undefined, 'Why it worked: '), t.why),
        el('p', undefined, el('b', undefined, 'For you: '), t.how),
        t.script ? el('details', undefined, el('summary', undefined, 'The script'), el('div', { class: 'mail-text' }, t.script)) : null,
        el(
          'div',
          { class: 'head__actions' },
          href ? outLink(href, 'See it') : null,
          t.is_sample ? null : actButton('Not for me', 'btn btn--sm', () => socialAct(`trends/${t.id}/no`, {}, 'Fine. It will not come back.')),
          t.is_sample ? null : actButton('Write it', 'btn btn--sm', () => socialAct(`trends/${t.id}/write`, {}, 'On it. The draft comes in here.')),
        ),
      );
    }

    function openPostedDrawer(p: Record<string, unknown>): void {
      const href = safeHttps(p.url);
      const fields = Object.keys(NUMBER_LABEL).map((key) => ({ key, input: el('input', { id: `num-${key}`, type: 'number', min: '0', step: '1', inputmode: 'numeric', value: p[key] === null ? '' : String(p[key]) }) }));
      const url = el('input', { id: 'num-url', type: 'url', maxlength: '1000', placeholder: 'https://', value: String(p.url || '') });
      openDrawer(
        String(p.title),
        [
          el('dl', { class: 'facts' }, fact('Account', platformName(p.platform)), fact('Kind', TOPIC_LABEL[String(p.topic)]), fact('Posted', p.posted_at ? fmtDateTime(String(p.posted_at)) : null), fact('Link', href ? outLink(href, 'Open the post') : null)),
          el('div', { class: 'mail-text' }, String(p.body || '')),
          el('h3', undefined, 'How did it do?'),
          el(
            'div',
            { class: 'form-stack' },
            el('div', { class: 'form-2' }, ...fields.map((f) => el('div', undefined, el('label', { for: `num-${f.key}` }, NUMBER_LABEL[f.key]), f.input))),
            el('div', undefined, el('label', { for: 'num-url' }, 'Link to the post'), url),
          ),
        ],
        p.is_sample
          ? [el('span', { class: 'muted' }, 'Sample data.')]
          : [el('span'), actButton('Save', 'btn btn--primary', () => socialAct(`posts/${String(p.id)}`, { action: 'numbers', url: url.value.trim(), ...Object.fromEntries(fields.map((f) => [f.key, f.input.value])) }, 'Saved.'))],
      );
    }

    function openVoiceForm(): void {
      const samples = el('textarea', { id: 'voice-samples', rows: '16', maxlength: '15000', placeholder: 'Posts, emails or messages you wrote yourself. Three or more is best.' });
      openDrawer(
        'Teach it your voice',
        [el('label', { for: 'voice-samples' }, 'Your own texts'), samples, el('p', { class: 'field-hint' }, 'At least 200 characters. Take out names and anything private first. The result is one note you can read and change under Memory.')],
        [el('span'), actButton('Learn from these', 'btn btn--primary', () => socialAct('voice', { samples: samples.value }, 'Reading them now.'))],
      );
      samples.focus();
    }

    function drawSocial(host: HTMLElement, page: SocialPage): void {
      busyNotice(host);
      const mine = detail.drafts.filter((d) => d.handled);
      const waiting = mine.filter((d) => ['waiting', 'unsure', 'returned', 'sending'].includes(d.status));
      const approved = mine.filter((d) => d.status === 'approved');
      const past = mine.filter((d) => ['sent', 'sent_by_hand', 'dropped'].includes(d.status));
      const shots = detail.extra_items.filter((s) => s.status === 'wanted');
      const ideas = detail.work_items.filter((p) => p.status === 'idea');
      const posted = detail.work_items.filter((p) => p.status === 'posted');
      const count = (n: number, max: number): HTMLElement => el('span', { class: 'muted' }, `${n} of ${max}`);

      if (!page.has_voice) {
        host.append(
          el(
            'div',
            { class: 'notice notice--quiet' },
            el('span', undefined, 'It does not know how you write yet. Paste a few texts of your own and the drafts will sound like you.'),
            el('button', { type: 'button', class: 'btn btn--sm', onClick: openVoiceForm }, 'Teach it your voice'),
          ),
        );
      }
      host.append(
        el(
          'div',
          { class: 'card' },
          el('div', { class: 'card__head' }, el('h2', undefined, 'Posts waiting on you'), count(waiting.filter((d) => !d.is_sample).length, page.limits.waiting)),
          waiting.length ? draftRows(waiting) : el('p', { class: 'empty' }, 'Nothing waits for you.'),
        ),
      );
      if (approved.length) host.append(el('div', { class: 'card' }, el('h2', undefined, 'Going out'), draftRows(approved)));
      if (shots.length) {
        host.append(
          el(
            'div',
            { class: 'card' },
            el('div', { class: 'card__head' }, el('h2', undefined, 'Photos and clips it needs'), count(shots.filter((s) => !s.is_sample).length, page.limits.shots)),
            el('ul', { class: 'rows' }, ...shots.map((s) =>
              socialRow(() => openShotDrawer(s), [String(s.title), samplePill(s.is_sample)], [s.media === 'clip' ? 'Clip' : 'Photo', s.seconds ? `${String(s.seconds)} seconds` : '', s.hold ? `hold it ${String(s.hold)}` : ''].filter(Boolean).join(' · '), [el('span', { class: 'pill pill--wait' }, 'Wanted')]))),
          ),
        );
      }
      host.append(
        el(
          'div',
          { class: 'card' },
          el('div', { class: 'card__head' }, el('h2', undefined, 'Ideas'), el('div', { class: 'head__actions' }, count(ideas.filter((p) => !p.is_sample).length, page.limits.ideas), el('button', { type: 'button', class: 'btn btn--sm', onClick: () => openAddIdea(page) }, 'Add an idea'))),
          ideas.length
            ? el('ul', { class: 'rows' }, ...ideas.map((p) =>
                socialRow(() => openIdeaDrawer(p), [String(p.title), samplePill(p.is_sample)], String(p.notes || '').slice(0, 140), [el('span', { class: 'pill pill--idle' }, p.platform ? platformName(p.platform) : 'Any account'), el('div', undefined, fmtDate(String(p.created_at)))])))
            : el('p', { class: 'empty' }, 'No open ideas. Anything that made you stop this week will do.'),
        ),
      );
      if (page.trends.length) {
        host.append(el('div', { class: 'card' }, el('h2', undefined, 'Trends for you'), el('p', { class: 'muted' }, 'Take the idea, never the words.'), el('div', { class: 'trends' }, ...page.trends.map(trendCard))));
      }
      if (posted.length) {
        const averages = page.month.averages;
        host.append(
          el(
            'div',
            { class: 'card' },
            el('h2', undefined, 'Posted'),
            el('p', { class: 'muted' }, averages
              ? `Average of the last 30 days: ${Object.entries(averages).map(([k, v]) => `${v} ${NUMBER_LABEL[k].toLowerCase()}`).join(', ')}.`
              : `Open a post to add its numbers. Averages show from ${page.month.needed} posts on. ${page.month.counted} have numbers this month.`),
            el('ul', { class: 'rows' }, ...posted.slice(0, 30).map((p) =>
              socialRow(
                () => openPostedDrawer(p),
                [String(p.title), samplePill(p.is_sample)],
                [platformName(p.platform), ...Object.keys(NUMBER_LABEL).filter((k) => p[k] !== null).map((k) => `${String(p[k])} ${NUMBER_LABEL[k].toLowerCase()}`)].join(' · '),
                [el('div', undefined, p.posted_at ? fmtDate(String(p.posted_at)) : '')],
              ))),
          ),
        );
      }
      if (page.has_voice) {
        host.append(
          el('div', { class: 'card' }, el('div', { class: 'card__head' }, el('h2', undefined, 'Your voice'), el('button', { type: 'button', class: 'btn btn--sm', onClick: openVoiceForm }, 'Add more texts')), el('p', { class: 'muted' }, 'Every draft is written with your voice file. Read or change it under Memory.')),
        );
      }
      if (past.length) host.append(el('details', { class: 'card fold' }, el('summary', undefined, `Posted and dropped (${past.length})`), draftRows(past)));

      // Direct links such as #employee/social/waiting/post, for a look and for screenshots.
      const wanted: Record<string, DraftView | undefined> = {
        post: waiting.find((d) => d.status === 'waiting'), changed: waiting.find((d) => d.previous), approved: approved[0], unsure: waiting.find((d) => d.status === 'unsure'),
      };
      const target = requestedSub ? wanted[requestedSub] : undefined;
      if (target) openDraftDrawer(target);
      else if (requestedSub === 'shot' && shots[0]) openShotDrawer(shots[0]);
      else if (requestedSub === 'idea' && ideas[0]) openIdeaDrawer(ideas[0]);
      else if (requestedSub === 'posted' && posted[0]) openPostedDrawer(posted[0]);
    }

    function drawOutreach(host: HTMLElement, page: OutreachPage): void {
      busyNotice(host);

      const onHold = detail.work_items.filter((c) => c.hold);
      if (onHold.length) {
        const cards = onHold.map((c) => {
          const m = page.mail.find((x) => x.outreach_id === c.id && x.kind === 'unclear');
          return el(
            'div',
            { class: 'hold' },
            el('strong', undefined, String(c.company), samplePill(c.is_sample)),
            el('blockquote', { class: 'quote' }, m ? m.body : String(c.hold)),
            c.is_sample ? null : el('div', { class: 'drawer__actions' }, ...holdButtons(c)),
          );
        });
        host.append(
          el('div', { class: 'card' }, el('h2', undefined, 'Do they want you to stop?'), el('p', { class: 'muted' }, 'Nothing goes out to them until you decide.'), ...cards),
        );
      }

      const open = detail.drafts.filter((d) => d.handled && ['waiting', 'unsure', 'returned', 'sending'].includes(d.status));
      host.append(
        el(
          'div',
          { class: 'card' },
          el('h2', undefined, 'Drafts waiting on you'),
          open.length ? draftRows(open) : el('p', { class: 'empty' }, 'Nothing waits for you.'),
        ),
      );

      const box = page.mailbox;
      const checkBtn = checkMailButton('/api/outreach/check-mail');

      const live = detail.work_items.filter((c) => c.status !== 'closed');
      const closed = detail.work_items.filter((c) => c.status === 'closed');
      const rowsOf = (items: Array<Record<string, unknown>>): HTMLElement => {
        const list = el('ul', { class: 'rows' });
        for (const c of items) {
          const state = COMPANY_STATUS[String(c.status)] || { label: String(c.status), pill: 'pill--idle' };
          list.append(
            el(
              'li',
              undefined,
              el(
                'button',
                { type: 'button', class: 'row', onClick: () => openCompanyDrawer(c) },
                el(
                  'div',
                  { class: 'row__main' },
                  el('strong', undefined, String(c.company), samplePill(c.is_sample), c.bounced ? el('span', { class: 'pill pill--warn' }, 'Bounced') : null),
                  el('span', { class: 'row__sub' }, String(c.next_step || c.reason || '')),
                ),
                el(
                  'div',
                  { class: 'row__side' },
                  el('span', { class: `pill ${c.stopped ? 'pill--err' : state.pill}` }, c.stopped ? 'Asked to stop' : state.label),
                  el('div', undefined, c.due_at ? `Next ${fmtDate(String(c.due_at))}` : fmtDate(String(c.updated_at))),
                ),
              ),
            ),
          );
        }
        return list;
      };
      host.append(
        el(
          'div',
          { class: 'card' },
          el(
            'div',
            { class: 'card__head' },
            el('h2', undefined, 'Companies'),
            el('div', { class: 'head__actions' }, box.connected ? checkBtn : null, el('button', { type: 'button', class: 'btn btn--sm', onClick: openAddCompany }, 'Add a company')),
          ),
          el('p', { class: box.error ? 'error' : 'muted' }, mailboxText(box)),
          live.length ? rowsOf(live) : el('p', { class: 'empty' }, 'No companies yet. Add one, or switch on the routine that finds them.'),
        ),
        numbersCard(page),
      );
      if (closed.length) host.append(el('details', { class: 'card fold' }, el('summary', undefined, `Closed (${closed.length})`), rowsOf(closed)));
      const past = detail.drafts.filter((d) => d.handled && ['sent', 'sent_by_hand', 'dropped'].includes(d.status));
      if (past.length) host.append(el('details', { class: 'card fold' }, el('summary', undefined, `Sent and dropped (${past.length})`), draftRows(past)));

      // Direct links such as #employee/outreach/waiting/draft, for a look and for screenshots.
      const wanted: Record<string, DraftView | undefined> = {
        draft: open.find((d) => d.status === 'waiting' && !d.flags.length),
        flagged: open.find((d) => d.status === 'waiting' && d.flags.length > 0),
        changed: open.find((d) => d.previous),
        unsure: open.find((d) => d.status === 'unsure'),
      };
      const target = requestedSub ? wanted[requestedSub] : undefined;
      if (target) openDraftDrawer(target);
      else if (requestedSub === 'company' && live[0]) openCompanyDrawer(live[0]);
    }

    function openBuildBriefDrawer(item: Record<string, unknown>, briefTextOverride?: string): void {
      const briefText =
        briefTextOverride ||
        String(item.build_brief || '') ||
        [
          `# Build Brief: ${String(item.title || '')}`,
          item.problem ? `Problem: ${String(item.problem)}` : '',
          item.build_scope ? `Version 1 scope:\n${String(item.build_scope)}` : '',
          item.build_stack ? `Stack and costs:\n${String(item.build_stack)}` : '',
          item.build_steps ? `Steps:\n${String(item.build_steps)}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');

      const copyBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary',
          onClick: () => {
            navigator.clipboard?.writeText(briefText).then(
              () => showToast('Build brief copied for your coding tool.'),
              () => showToast('Could not access clipboard.', true),
            );
          },
        },
        'Copy build brief',
      );

      openDrawer(
        `Build brief: ${String(item.title || 'Finding')}`,
        [
          el(
            'p',
            { class: 'muted' },
            'Paste this brief directly into your coding tool. It includes the problem, opened proof, scope, stack, and steps.',
          ),
          el('pre', { class: 'brief-box' }, briefText),
        ],
        [
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn--sm',
              onClick: () => openResearchDrawer(item),
            },
            'Back to report',
          ),
          copyBtn,
        ],
      );
    }

    function openResearchDrawer(item: Record<string, unknown>): void {
      const proof = Array.isArray(item.proof)
        ? (item.proof as Array<{ url?: string; quote?: string; who?: string; opened_at?: string; note?: string }>)
        : [];
      const proofList = el('ul', { class: 'proof-list' });
      for (const p of proof) {
        const href = safeHttps(p.url);
        const byLine = [p.who ? `By ${p.who}` : '', p.opened_at ? `Opened ${fmtDateTime(p.opened_at)}` : '']
          .filter(Boolean)
          .join(' · ');
        proofList.append(
          el(
            'li',
            undefined,
            href
              ? el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, href)
              : el('span', undefined, String(p.url || '')),
            byLine ? el('div', { class: 'muted' }, byLine) : null,
            p.quote ? el('div', undefined, `"${p.quote}"`) : null,
            p.note ? el('div', { class: 'muted' }, p.note) : null,
          ),
        );
      }

      const findingId = Number(item.id);
      const isDrop = item.verdict === 'drop';

      async function sendDecision(decision: 'build' | 'later' | 'no' | 'reviewed'): Promise<void> {
        try {
          const res = await apiFetch<{ finding: Record<string, unknown>; build_brief: string | null }>(
            `/api/research/${findingId}/decide`,
            { method: 'POST', body: { decision } },
          );
          if (decision === 'build') {
            showToast('Marked to build. Build brief ready to copy.');
            await renderEmployee(id, 'waiting');
            openBuildBriefDrawer(res.finding, res.build_brief || undefined);
          } else {
            drawer.close();
            showToast(
              decision === 'reviewed'
                ? 'Marked as reviewed.'
                : decision === 'later'
                  ? 'Saved for later.'
                  : 'Marked as no.',
            );
            await renderEmployee(id, 'waiting');
          }
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not update finding.', true);
        }
      }

      const askBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--sm',
          onClick: () => {
            pendingChatDraft = {
              employeeId: id,
              text: `About finding #${findingId} ("${String(item.title || '')}"): `,
            };
            drawer.close();
            location.hash = `#employee/${encodeURIComponent(id)}/chats/new`;
          },
        },
        'Ask a question',
      );

      const footActions: Child[] = [];
      if (item.needs_review) {
        footActions.push(
          el('button', { type: 'button', class: 'btn btn--sm', onClick: () => void sendDecision('reviewed') }, 'Mark reviewed'),
        );
      }
      if (!isDrop) {
        footActions.push(
          el('button', { type: 'button', class: 'btn btn--primary btn--sm', onClick: () => void sendDecision('build') }, 'Build it'),
          el('button', { type: 'button', class: 'btn btn--sm', onClick: () => void sendDecision('later') }, 'Later'),
          el('button', { type: 'button', class: 'btn btn--danger btn--sm', onClick: () => void sendDecision('no') }, 'No'),
        );
      }
      footActions.push(askBtn);

      const facts = el(
        'dl',
        { class: 'facts' },
        el('div', undefined, el('dt', undefined, 'Verdict'), el('dd', undefined, String(item.verdict || 'pending'))),
        el('div', undefined, el('dt', undefined, 'Status'), el('dd', undefined, String(item.status || 'new'))),
        item.who ? el('div', undefined, el('dt', undefined, 'Who'), el('dd', undefined, String(item.who))) : null,
        item.v1_days ? el('div', undefined, el('dt', undefined, 'V1 build time'), el('dd', undefined, `${String(item.v1_days)} days`)) : null,
        item.monthly_cost !== undefined && item.monthly_cost !== null
          ? el('div', undefined, el('dt', undefined, 'Running cost'), el('dd', undefined, `${fmtMoney(Number(item.monthly_cost))}/month`))
          : null,
        item.pricing ? el('div', undefined, el('dt', undefined, 'Starting price'), el('dd', undefined, String(item.pricing))) : null,
      );

      openDrawer(
        String(item.title || 'Research finding'),
        [
          item.needs_review
            ? el('div', { class: 'notice notice--sample' }, el('strong', undefined, 'Something changed, look again. '), 'New watchlist facts were saved beside your decision below.')
            : null,
          facts,
          item.verdict_why ? el('p', { class: 'muted' }, String(item.verdict_why)) : null,
          item.problem ? el('h3', undefined, '1. The problem') : null,
          item.problem ? renderProse(String(item.problem)) : null,
          item.how_often ? el('p', undefined, el('strong', undefined, 'How often: '), String(item.how_often)) : null,
          item.cost_to_them ? el('p', undefined, el('strong', undefined, 'Cost to them: '), String(item.cost_to_them)) : null,
          item.example ? el('p', undefined, el('strong', undefined, 'Real example: '), String(item.example)) : null,
          item.case_against ? el('h4', undefined, 'Case against it') : null,
          item.case_against ? renderProse(String(item.case_against)) : null,
          proof.length ? el('h3', undefined, '2. The proof') : null,
          proof.length ? proofList : null,
          item.pay_today || item.rivals ? el('h3', undefined, '3. Money and rivals') : null,
          item.pay_today ? el('p', undefined, el('strong', undefined, 'Who pays today: '), String(item.pay_today)) : null,
          item.rivals ? renderProse(String(item.rivals)) : null,
          item.build_scope || item.build_stack || item.build_steps ? el('h3', undefined, '4. How to build it') : null,
          item.build_scope ? renderProse(String(item.build_scope)) : null,
          item.build_stack ? el('p', undefined, el('strong', undefined, 'Tools and costs: '), String(item.build_stack)) : null,
          item.build_steps ? renderProse(String(item.build_steps)) : null,
          item.build_by_owner ? el('p', undefined, el('strong', undefined, 'Only you can do: '), String(item.build_by_owner)) : null,
          item.launch_where || item.launch_posts ? el('h3', undefined, '5. How to launch it') : null,
          item.launch_where ? el('p', undefined, el('strong', undefined, 'Where to publish: '), String(item.launch_where)) : null,
          item.launch_posts ? renderProse(String(item.launch_posts)) : null,
          item.watchlist_notes ? el('h3', undefined, 'Watchlist updates') : null,
          item.watchlist_notes ? renderProse(String(item.watchlist_notes)) : null,
        ],
        [el('div', { class: 'drawer__actions' }, ...footActions)],
      );
    }

    function openEditRoutineDrawer(r: RoutineView): void {
      const allDays: Array<[string, string]> = [
        ['mon', 'Mon'],
        ['tue', 'Tue'],
        ['wed', 'Wed'],
        ['thu', 'Thu'],
        ['fri', 'Fri'],
        ['sat', 'Sat'],
        ['sun', 'Sun'],
      ];
      const chosen = new Set(r.days);
      const dayGrid = el('div', { class: 'day-picker' });
      for (const [code, label] of allDays) {
        const cb = el('input', {
          type: 'checkbox',
          id: `r-day-${code}`,
          checked: chosen.has(code),
          onChange: () => {
            if (cb.checked) chosen.add(code);
            else chosen.delete(code);
          },
        });
        dayGrid.append(el('label', { class: 'day-chip', for: `r-day-${code}` }, cb, el('span', undefined, label)));
      }

      const timeInput = el('input', {
        id: 'r-time-input',
        type: 'time',
        value: r.run_time,
      });

      const saveBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary',
          onClick: async () => {
            try {
              await apiFetch(`/api/employees/${encodeURIComponent(id)}/routines/${encodeURIComponent(r.key)}`, {
                method: 'PATCH',
                body: { days: Array.from(chosen), run_time: timeInput.value },
              });
              drawer.close();
              showToast('Schedule updated.');
              await renderEmployee(id, 'routines');
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not update schedule.', true);
            }
          },
        },
        'Save schedule',
      );

      openDrawer(
        `Edit ${r.name}`,
        [
          el('p', { class: 'muted' }, r.about),
          el('label', { class: 'label' }, 'Days'),
          dayGrid,
          el('label', { for: 'r-time-input' }, 'Time (24-hour, your workspace time zone)'),
          timeInput,
        ],
        [el('span', { class: 'muted' }, `Expected cost: ${r.expected_cost_label}`), saveBtn],
      );
    }

    function openQuestionDrawer(q: EmployeeDetail['questions'][number]): void {
      const area = el('textarea', { id: 'q-answer-input', rows: '4', placeholder: 'Type your answer...' });
      area.value = q.answer || '';
      const saveBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary',
          onClick: async () => {
            try {
              await apiFetch(`/api/employees/${encodeURIComponent(id)}/questions/${q.id}`, {
                method: 'POST',
                body: { answer: area.value },
              });
              drawer.close();
              showToast('Answer saved.');
              await renderEmployee(id, activeTab);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not save answer.', true);
            }
          },
        },
        'Save answer',
      );
      openDrawer(
        'Question for you',
        [
          renderProse(q.question),
          el('label', { for: 'q-answer-input' }, 'Your answer'),
          area,
        ],
        [el('span', { class: 'muted' }, 'Saved answers are kept so this is not asked again.'), saveBtn],
      );
    }

    function openNoteDrawer(note?: EmployeeDetail['notes'][number]): void {
      const kinds = Object.entries(detail.note_limits);
      const select = el('select', { id: 'note-kind', disabled: Boolean(note) });
      for (const [k, info] of kinds) {
        const opt = el('option', { value: k }, `${info.label} (max ${info.maxChars} chars)`);
        if (note && note.kind === k) opt.selected = true;
        select.append(opt);
      }
      const area = el('textarea', { id: 'note-body', rows: '5', placeholder: 'Write a short, clear note...' });
      area.value = note ? note.body : '';

      const foot: Child[] = [];
      if (note) {
        foot.push(
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn--danger',
              onClick: async () => {
                try {
                  await apiFetch(`/api/employees/${encodeURIComponent(id)}/notes/${note.id}`, { method: 'DELETE' });
                  drawer.close();
                  showToast('Note deleted.');
                  await renderEmployee(id, 'memory');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not delete note.', true);
                }
              },
            },
            'Delete',
          ),
        );
      } else {
        foot.push(el('span'));
      }
      foot.push(
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn--primary',
            onClick: async () => {
              try {
                if (note) {
                  await apiFetch(`/api/employees/${encodeURIComponent(id)}/notes/${note.id}`, {
                    method: 'PATCH',
                    body: { body: area.value },
                  });
                } else {
                  await apiFetch(`/api/employees/${encodeURIComponent(id)}/notes`, {
                    method: 'POST',
                    body: { kind: select.value, body: area.value },
                  });
                }
                drawer.close();
                showToast('Note saved.');
                await renderEmployee(id, 'memory');
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Could not save note.', true);
              }
            },
          },
          'Save note',
        ),
      );

      openDrawer(
        note ? 'Edit memory note' : 'Add memory note',
        [
          el('label', { for: 'note-kind' }, 'Category'),
          select,
          el('label', { for: 'note-body' }, 'Note'),
          area,
        ],
        foot,
      );
    }

    function drawTab(host: HTMLElement): void {
      stopPolling();
      clear(host);

      if (activeTab === 'chats') {
        const threadPills = new Map<number, HTMLElement>();

        function threadStatusInfo(status: string | null | undefined): { cls: string; text: string } {
          if (status === 'failed') return { cls: 'pill pill--err', text: 'Failed' };
          if (status === 'working') return { cls: 'pill pill--wait', text: 'Working' };
          if (status === 'queued') return { cls: 'pill pill--wait', text: 'Queued' };
          return { cls: 'pill pill--idle', text: 'Done' };
        }

        function chatSignature(ch: EmployeeDetail['chats'][number]): string {
          const stepLabels = Array.isArray(ch.steps) ? ch.steps.map((s) => s.label).join('|') : '';
          return [
            ch.status,
            ch.live_status || '',
            stepLabels,
            String(ch.cost),
            String(ch.retried_by_id || ''),
            String((ch.answer || '').length),
            ch.error || '',
          ].join('::');
        }

        function buildChatTurn(ch: EmployeeDetail['chats'][number], activeThreadId: number | null): HTMLElement {
          const turn = el('div', {
            class: 'chat-turn',
            'data-chat-id': String(ch.id),
            'data-sig': chatSignature(ch),
          });
          if (ch.routine_key) {
            turn.append(
              el(
                'div',
                { class: 'chat-bubble' },
                el(
                  'div',
                  { class: 'chat-bubble__head' },
                  el('strong', undefined, 'Routine'),
                  el('span', undefined, fmtDateTime(ch.asked_at)),
                ),
                el(
                  'details',
                  { class: 'chat-steps-fold' },
                  el('summary', undefined, 'Routine instructions'),
                  renderProse(ch.question),
                ),
              ),
            );
          } else {
            turn.append(
              el(
                'div',
                { class: 'chat-bubble chat-bubble--owner' },
                el('div', { class: 'chat-bubble__head' }, el('strong', undefined, 'You'), el('span', undefined, fmtDateTime(ch.asked_at))),
                renderProse(ch.question),
              ),
            );
          }

          const stepItems = Array.isArray(ch.steps) ? ch.steps : [];

          if (ch.status === 'working' || ch.status === 'queued') {
            const liveText = ch.live_status || stepItems[stepItems.length - 1]?.label || (ch.status === 'queued' ? 'Waiting in queue...' : 'Working...');
            const stepList = stepItems.length
              ? el('ul', { class: 'chat-steps' }, ...stepItems.map((s) => el('li', undefined, s.label)))
              : null;
            turn.append(
              el(
                'div',
                { class: 'chat-bubble chat-bubble--working' },
                el(
                  'div',
                  { class: 'chat-bubble__head' },
                  el('span', { class: 'chat-live' }, el('span', { class: 'chat-dot', 'aria-hidden': 'true' }), liveText),
                  el('span', { class: 'pill pill--wait' }, ch.status === 'queued' ? 'Queued' : 'Working'),
                ),
                stepList,
                ch.cost > 0
                  ? el('div', { class: 'chat-bubble__foot' }, el('span', undefined, `Cost so far: ${fmtMoney(ch.cost)}`, samplePill(ch.is_sample)))
                  : null,
              ),
            );
          } else if (ch.status === 'failed') {
            const stepsFold = stepItems.length
              ? el(
                  'details',
                  { class: 'chat-steps-fold' },
                  el('summary', undefined, `Steps before stopping (${stepItems.length})`),
                  el('ul', { class: 'chat-steps' }, ...stepItems.map((s) => el('li', undefined, s.label))),
                )
              : null;
            const retryAction: Child = ch.retried_by_id
              ? el('span', { class: 'muted' }, 'Retried')
              : (() => {
                  const retryBtn = el(
                    'button',
                    {
                      type: 'button',
                      class: 'btn btn--primary btn--sm',
                      onClick: async () => {
                        if (retryBtn.disabled) return;
                        retryBtn.disabled = true;
                        retryBtn.textContent = 'Retrying...';
                        try {
                          await apiFetch(`/api/employees/${encodeURIComponent(id)}/chats/${ch.id}/retry`, {
                            method: 'POST',
                            body: {},
                          });
                          showToast('Queued a retry.');
                          await renderEmployee(id, 'chats', activeThreadId ? String(activeThreadId) : undefined);
                        } catch (err) {
                          const msg = err instanceof Error ? err.message : 'Could not retry.';
                          showToast(msg, true);
                          if (!/already retried/i.test(msg)) {
                            retryBtn.disabled = false;
                            retryBtn.textContent = 'Try again';
                          } else {
                            retryBtn.textContent = 'Retried';
                          }
                        }
                      },
                    },
                    'Try again',
                  );
                  return retryBtn;
                })();
            turn.append(
              el(
                'div',
                { class: 'chat-bubble chat-bubble--failed' },
                el(
                  'div',
                  { class: 'chat-bubble__head' },
                  el('strong', undefined, `${detail.display_name} stopped`),
                  el('span', { class: 'pill pill--err' }, 'Failed'),
                ),
                el('p', { class: 'error' }, ch.error || 'This run failed. Press Try again.'),
                stepsFold,
                el(
                  'div',
                  { class: 'chat-bubble__foot' },
                  el('span', undefined, `Cost recorded: ${fmtMoney(ch.cost)}`, samplePill(ch.is_sample)),
                  retryAction,
                ),
              ),
            );
          } else {
            const stepsFold = stepItems.length
              ? el(
                  'details',
                  { class: 'chat-steps-fold' },
                  el('summary', undefined, `Steps (${stepItems.length})`),
                  el('ul', { class: 'chat-steps' }, ...stepItems.map((s) => el('li', undefined, s.label))),
                )
              : null;
            turn.append(
              el(
                'div',
                { class: 'chat-bubble' },
                el(
                  'div',
                  { class: 'chat-bubble__head' },
                  el('strong', undefined, detail.display_name, samplePill(ch.is_sample)),
                  el('span', undefined, fmtDateTime(ch.finished_at || ch.asked_at)),
                ),
                renderProse(ch.answer || ''),
                stepsFold,
                el(
                  'div',
                  { class: 'chat-bubble__foot' },
                  el('span', undefined, `Run cost: ${fmtMoney(ch.cost)}`),
                  el('span', { class: 'pill pill--active' }, 'Done'),
                ),
              ),
            );
          }
          return turn;
        }

        function chatsForThread(tid: number): EmployeeDetail['chats'] {
          const cached = loadedThreads.get(tid);
          if (cached) return cached;
          return detail.chats.filter((c) => c.thread_id === tid).sort((a, b) => a.id - b.id);
        }

        const layout = el('div', { class: 'chat-layout' });

        // Left: Thread list
        const sidebar = el('aside', { class: 'card chat-sidebar' });
        sidebar.append(
          el(
            'div',
            { class: 'card__head' },
            el('h2', undefined, 'Threads'),
            el(
              'button',
              {
                type: 'button',
                class: 'btn btn--primary btn--sm',
                onClick: () => {
                  selectedThreadId = null;
                  drawTab(host);
                },
              },
              'New chat',
            ),
          ),
        );

        if (!detail.threads.length) {
          sidebar.append(el('p', { class: 'empty' }, 'No chats yet. Start one on the right.'));
        } else {
          const tList = el('ul', { class: 'chat-threads' });
          for (const t of detail.threads) {
            const tChats = chatsForThread(t.id);
            const fallbackStatus = tChats[tChats.length - 1]?.status;
            const info = threadStatusInfo(t.latest_status || fallbackStatus);
            const pill = el('span', { class: info.cls }, info.text);
            threadPills.set(t.id, pill);
            tList.append(
              el(
                'li',
                undefined,
                el(
                  'button',
                  {
                    type: 'button',
                    class: 'chat-thread-btn',
                    'aria-current': selectedThreadId === t.id ? 'true' : undefined,
                    onClick: () => {
                      selectedThreadId = t.id;
                      drawTab(host);
                    },
                  },
                  el('strong', undefined, t.title, samplePill(t.is_sample)),
                  el('div', { class: 'chat-thread-meta' }, pill, el('span', undefined, fmtDate(t.updated_at))),
                ),
              ),
            );
          }
          sidebar.append(tList);
        }

        // Right: Conversation stream + composer (composer is never wiped during live polling)
        const mainCard = el('section', { class: 'card chat-main' });
        const activeThread = detail.threads.find((t) => t.id === selectedThreadId) || null;
        const initialChats = activeThread ? chatsForThread(activeThread.id) : [];

        mainCard.append(
          el(
            'div',
            { class: 'card__head' },
            el('h2', undefined, activeThread ? activeThread.title : `New chat with ${detail.display_name}`),
            activeThread ? samplePill(activeThread.is_sample) : null,
          ),
        );

        const pollWarn = el('div', { class: 'chat-poll-warn', role: 'status', hidden: true }, 'Connection lost, trying again...');
        const stream = el('div', { class: 'chat-stream' });

        function syncStream(chats: EmployeeDetail['chats'], tid: number | null): void {
          if (!chats.length) {
            clear(stream);
            stream.append(
              el(
                'div',
                { class: 'empty--box' },
                el('h3', undefined, `Ask ${detail.display_name} anything`),
                el('p', { class: 'muted' }, 'Runs execute in the background, show live steps, save notes to memory, and stop before your monthly limit.'),
              ),
            );
            return;
          }

          // Remove empty-state box if present when real chats arrive.
          if (stream.querySelector('.empty--box')) {
            clear(stream);
          }

          const existingById = new Map<number, HTMLElement>();
          for (const node of Array.from(stream.querySelectorAll<HTMLElement>('.chat-turn[data-chat-id]'))) {
            existingById.set(Number(node.dataset.chatId), node);
          }

          for (const ch of chats) {
            const sig = chatSignature(ch);
            const existing = existingById.get(ch.id);
            if (existing) {
              if (existing.dataset.sig !== sig) {
                const wasStepsOpen = existing.querySelector('details.chat-steps-fold')?.hasAttribute('open') ?? false;
                const replacement = buildChatTurn(ch, tid);
                if (wasStepsOpen) {
                  replacement.querySelector('details.chat-steps-fold')?.setAttribute('open', '');
                }
                existing.replaceWith(replacement);
              }
            } else {
              stream.append(buildChatTurn(ch, tid));
            }
          }

          if (tid !== null) {
            const latest = chats[chats.length - 1];
            const pill = threadPills.get(tid);
            if (pill && latest) {
              const info = threadStatusInfo(latest.status);
              pill.className = info.cls;
              pill.textContent = info.text;
            }
            const tEntry = detail.threads.find((t) => t.id === tid);
            if (tEntry && latest) tEntry.latest_status = latest.status;
          }
        }

        const needsFullThreadFetch = Boolean(
          activeThread &&
            !loadedThreads.has(activeThread.id) &&
            (initialChats.length === 0 || (activeThread.chat_count !== undefined && initialChats.length < activeThread.chat_count)),
        );

        if (needsFullThreadFetch) {
          stream.append(el('p', { class: 'empty' }, 'Loading chat history...'));
        } else {
          syncStream(initialChats, activeThread ? activeThread.id : null);
        }

        mainCard.append(pollWarn, stream);

        // Composer form
        const msgInput = el('textarea', {
          id: 'chat-input',
          rows: '3',
          placeholder: `Ask ${detail.display_name} something...`,
        });
        if (pendingChatDraft && pendingChatDraft.employeeId === id && selectedThreadId === null) {
          msgInput.value = pendingChatDraft.text;
          pendingChatDraft = null;
        }
        const sendBtn = el('button', { type: 'submit', class: 'btn btn--primary' }, 'Send');
        const composer = el(
          'form',
          {
            class: 'chat-composer',
            onSubmit: async (ev) => {
              ev.preventDefault();
              const text = msgInput.value.trim();
              if (!text) return;
              sendBtn.disabled = true;
              sendBtn.textContent = 'Sending...';
              try {
                const res = await apiFetch<{ thread: { id: number } }>(`/api/employees/${encodeURIComponent(id)}/chats`, {
                  method: 'POST',
                  body: {
                    thread_id: selectedThreadId || undefined,
                    message: text,
                  },
                });
                msgInput.value = '';
                await renderEmployee(id, 'chats', String(res.thread.id));
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Could not send message.', true);
                sendBtn.disabled = false;
                sendBtn.textContent = 'Send';
              }
            },
          },
          el('label', { for: 'chat-input', class: 'visually-hidden' }, `Message ${detail.display_name}`),
          msgInput,
          el(
            'div',
            { class: 'chat-composer__bar' },
            el(
              'span',
              { class: 'muted' },
              detail.claude_configured
                ? `Monthly spend: ${fmtMoney(detail.month_cost)} · Limit: ${fmtMoney(detail.monthly_limit)}`
                : 'Set ANTHROPIC_API_KEY=... in .env and restart to send messages.',
            ),
            sendBtn,
          ),
        );
        mainCard.append(composer);

        layout.append(sidebar, mainCard);
        host.append(layout);

        const myGen = pollGen;
        const backoffMs = [2000, 3500, 5000, 8000, 10000];
        let consecutiveErrors = 0;

        function schedulePoll(tid: number, delayMs: number): void {
          if (myGen !== pollGen) return;
          pollTimer = window.setTimeout(async () => {
            if (myGen !== pollGen) return;
            try {
              const latest = await apiFetch<{ chats: EmployeeDetail['chats'] }>(
                `/api/employees/${encodeURIComponent(id)}/threads/${tid}`,
              );
              if (myGen !== pollGen) return;
              consecutiveErrors = 0;
              pollWarn.hidden = true;
              loadedThreads.set(tid, latest.chats);
              const otherChats = detail.chats.filter((c) => c.thread_id !== tid);
              detail.chats = [...otherChats, ...latest.chats];
              syncStream(latest.chats, tid);
              const stillActive = latest.chats.some(
                (c) => !c.is_sample && (c.status === 'working' || c.status === 'queued'),
              );
              if (stillActive) schedulePoll(tid, 1200);
            } catch {
              if (myGen !== pollGen) return;
              consecutiveErrors++;
              if (consecutiveErrors >= 3) {
                pollWarn.hidden = false;
              }
              const wait = backoffMs[Math.min(consecutiveErrors - 1, backoffMs.length - 1)];
              schedulePoll(tid, wait);
            }
          }, delayMs);
        }

        if (activeThread) {
          const tid = activeThread.id;
          if (needsFullThreadFetch) {
            void apiFetch<{ chats: EmployeeDetail['chats'] }>(`/api/employees/${encodeURIComponent(id)}/threads/${tid}`)
              .then((latest) => {
                if (myGen !== pollGen) return;
                loadedThreads.set(tid, latest.chats);
                const otherChats = detail.chats.filter((c) => c.thread_id !== tid);
                detail.chats = [...otherChats, ...latest.chats];
                syncStream(latest.chats, tid);
                const hasLive = latest.chats.some((c) => !c.is_sample && (c.status === 'working' || c.status === 'queued'));
                if (hasLive) schedulePoll(tid, 1200);
              })
              .catch(() => {
                if (myGen !== pollGen) return;
                clear(stream);
                stream.append(el('p', { class: 'error' }, 'Could not load this thread. Try opening it again.'));
              });
          } else {
            const hasLiveRealRun = initialChats.some((c) => !c.is_sample && (c.status === 'working' || c.status === 'queued'));
            if (hasLiveRealRun) {
              schedulePoll(tid, 1200);
            }
          }
        }
        return;
      }

      if (activeTab === 'waiting') {
        if (detail.supports_owner_updates) {
          const input = el('textarea', {
            id: 'owner-did-input',
            rows: '2',
            placeholder: 'What did you build, ship, or notice today? Social Media Manager reads this for future post ideas.',
          });
          const addBtn = el(
            'button',
            {
              type: 'button',
              class: 'btn btn--primary',
              onClick: async () => {
                if (!input.value.trim()) return;
                try {
                  await apiFetch(`/api/employees/${encodeURIComponent(id)}/updates`, {
                    method: 'POST',
                    body: { body: input.value },
                  });
                  input.value = '';
                  showToast('Saved to your updates.');
                  await renderEmployee(id, 'waiting');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not save update.', true);
                }
              },
            },
            'Save note',
          );
          host.append(
            el(
              'div',
              { class: 'card' },
              el('h2', undefined, 'What I did'),
              el('div', { class: 'update-box' }, el('div', { class: 'update-box__field' }, el('label', { for: 'owner-did-input', class: 'visually-hidden' }, 'What I did'), input), addBtn),
            ),
          );
        }

        const openQs = detail.questions.filter((q) => q.status === 'open');
        if (openQs.length) {
          const qList = el('ul', { class: 'rows' });
          for (const q of openQs) {
            qList.append(
              el(
                'li',
                undefined,
                el(
                  'button',
                  { type: 'button', class: 'row', onClick: () => openQuestionDrawer(q) },
                  el('div', { class: 'row__main' }, el('strong', undefined, q.question, samplePill(q.is_sample)), el('span', { class: 'row__sub' }, 'Click to answer')),
                  el('div', { class: 'row__side' }, fmtDate(q.asked_at)),
                ),
              ),
            );
          }
          host.append(el('div', { class: 'card' }, el('h2', undefined, 'Questions for you'), qList));
        }

        if (detail.outreach) drawOutreach(host, detail.outreach);
        if (detail.career) drawCareer(host, detail.career);
        if (detail.social) drawSocial(host, detail.social);
        if (detail.work_table === 'research') {
          const ideaInput = el('textarea', {
            id: 'research-idea-input',
            rows: '2',
            placeholder: 'Have a product problem in mind? Save it here and Product Researcher will investigate it first on the next run.',
          });
          const ideaBtn = el(
            'button',
            {
              type: 'button',
              class: 'btn btn--primary',
              onClick: async () => {
                if (!ideaInput.value.trim()) return;
                ideaBtn.disabled = true;
                try {
                  await apiFetch('/api/research/ideas', {
                    method: 'POST',
                    body: { idea: ideaInput.value },
                  });
                  ideaInput.value = '';
                  showToast('Idea saved. It will be researched first on the next run.');
                  await renderEmployee(id, 'waiting');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not save idea.', true);
                  ideaBtn.disabled = false;
                }
              },
            },
            'Queue idea',
          );
          const queuedIdeas = detail.extra_items;
          const queuedList = queuedIdeas.length
            ? el(
                'ul',
                { class: 'rows' },
                ...queuedIdeas.map((idea) =>
                  el(
                    'li',
                    undefined,
                    el(
                      'div',
                      { class: 'row' },
                      el(
                        'div',
                        { class: 'row__main' },
                        el('strong', undefined, String(idea.idea || '')),
                        el('span', { class: 'row__sub' }, `Queued ${fmtDate(String(idea.created_at || ''))}`),
                      ),
                      el(
                        'div',
                        { class: 'row__side' },
                        el(
                          'button',
                          {
                            type: 'button',
                            class: 'btn btn--danger btn--sm',
                            onClick: async () => {
                              try {
                                await apiFetch(`/api/research/ideas/${String(idea.id)}`, { method: 'DELETE' });
                                showToast('Idea removed.');
                                await renderEmployee(id, 'waiting');
                              } catch (err) {
                                showToast(err instanceof Error ? err.message : 'Could not remove idea.', true);
                              }
                            },
                          },
                          'Remove',
                        ),
                      ),
                    ),
                  ),
                ),
              )
            : null;
          host.append(
            el(
              'div',
              { class: 'card' },
              el('h2', undefined, 'Research my idea'),
              el(
                'div',
                { class: 'update-box' },
                el(
                  'div',
                  { class: 'update-box__field' },
                  el('label', { for: 'research-idea-input', class: 'visually-hidden' }, 'Research my idea'),
                  ideaInput,
                ),
                ideaBtn,
              ),
              queuedList,
            ),
          );

          const waitingFindings = detail.work_items.filter((i) => i.status === 'new');
          const buildFindings = detail.work_items.filter((i) => i.status === 'build');
          const laterFindings = detail.work_items.filter((i) => i.status === 'later');
          const droppedFindings = detail.work_items.filter((i) => i.status === 'dropped' || i.status === 'no');

          function renderFindingRows(items: Array<Record<string, unknown>>): HTMLElement {
            const list = el('ul', { class: 'rows' });
            for (const item of items) {
              const pillCls =
                item.verdict === 'build'
                  ? 'pill pill--active'
                  : item.verdict === 'drop'
                    ? 'pill pill--idle'
                    : 'pill pill--wait';
              list.append(
                el(
                  'li',
                  undefined,
                  el(
                    'button',
                    { type: 'button', class: 'row', onClick: () => openResearchDrawer(item) },
                    el(
                      'div',
                      { class: 'row__main' },
                      el(
                        'strong',
                        undefined,
                        String(item.title || 'Finding'),
                        samplePill(item.is_sample),
                        item.needs_review ? el('span', { class: 'pill pill--warn' }, 'Something changed, look again') : null,
                      ),
                      el('span', { class: 'row__sub' }, String(item.verdict_why || item.problem || '')),
                    ),
                    el(
                      'div',
                      { class: 'row__side' },
                      el('span', { class: pillCls }, String(item.verdict || item.status)),
                      el('div', undefined, fmtDate(String(item.updated_at || item.created_at || ''))),
                    ),
                  ),
                ),
              );
            }
            return list;
          }

          if (waitingFindings.length) {
            host.append(el('div', { class: 'card' }, el('h2', undefined, 'Findings waiting on you'), renderFindingRows(waitingFindings)));
          }
          if (buildFindings.length) {
            host.append(el('div', { class: 'card' }, el('h2', undefined, 'To build'), renderFindingRows(buildFindings)));
          }
          if (laterFindings.length) {
            host.append(el('div', { class: 'card' }, el('h2', undefined, 'Saved for later'), renderFindingRows(laterFindings)));
          }
          if (droppedFindings.length) {
            host.append(
              el(
                'details',
                { class: 'card fold' },
                el('summary', undefined, `Dropped and passed (${droppedFindings.length})`),
                renderFindingRows(droppedFindings),
              ),
            );
          }

          // Support direct sub-routes (#employee/researcher/waiting/build|drop|brief) for inspection and screenshots.
          if (requestedSub === 'build') {
            const target = detail.work_items.find((i) => i.verdict === 'build');
            if (target) openResearchDrawer(target);
          } else if (requestedSub === 'drop') {
            const target = detail.work_items.find((i) => i.verdict === 'drop');
            if (target) openResearchDrawer(target);
          } else if (requestedSub === 'brief') {
            const target = detail.work_items.find((i) => i.verdict === 'build');
            if (target) openBuildBriefDrawer(target);
          }
        }

        const passedItems = (detail.work_table === 'jobs' || detail.work_table === 'outreach')
          ? detail.extra_items
          : [];
        if (passedItems.length) {
          const pList = el('ul', { class: 'rows' });
          for (const item of passedItems) {
            const heading = [item.company, item.title].filter(Boolean).map(String).join(' · ') || 'Passed item';
            const reason = String(item.reason || '');
            pList.append(
              el(
                'li',
                undefined,
                el(
                  'button',
                  {
                    type: 'button',
                    class: 'row',
                    onClick: () => {
                      const link = safeHttps(item.url);
                      openDrawer(heading, [
                        el(
                          'dl',
                          { class: 'facts' },
                          item.company ? el('div', undefined, el('dt', undefined, 'Company'), el('dd', undefined, String(item.company))) : null,
                          item.title ? el('div', undefined, el('dt', undefined, 'Role'), el('dd', undefined, String(item.title))) : null,
                          link ? el('div', undefined, el('dt', undefined, 'Link'), el('dd', undefined, el('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, link))) : null,
                        ),
                        el('h3', undefined, 'Why it was passed'),
                        renderProse(reason),
                      ]);
                    },
                  },
                  el('div', { class: 'row__main' }, el('strong', undefined, heading, samplePill(item.is_sample)), el('span', { class: 'row__sub' }, reason)),
                  el('div', { class: 'row__side' }, fmtDate(String(item.created_at || ''))),
                ),
              ),
            );
          }
          host.append(
            el(
              'details',
              { class: 'card fold' },
              el('summary', undefined, `Passed on (${passedItems.length})`),
              pList,
            ),
          );
        }

        if (!detail.career && !detail.social && !openQs.length && !detail.work_items.length && !passedItems.length) {
          host.append(
            el(
              'div',
              { class: 'card' },
              el('div', { class: 'empty--box' }, el('h3', undefined, 'Nothing waiting on you'), el('p', { class: 'muted' }, detail.started ? 'New drafts, findings, and questions will land here.' : 'Press Start above to answer this employee\'s setup questions.')),
            ),
          );
        }
        return;
      }

      if (activeTab === 'routines') {
        const card = el('div', { class: 'card' });
        card.append(
          el(
            'div',
            { class: 'card__head' },
            el('h2', undefined, 'Routines'),
            el(
              'span',
              { class: 'muted' },
              detail.started
                ? 'Routines run on your workspace time zone at most once a day.'
                : 'Press Start above before switching on any routine.',
            ),
          ),
        );
        const list = el('ul', { class: 'rows' });
        for (const r of detail.routines) {
          const isComingLater = Boolean(r.coming_later);
          const lastMetaParts: string[] = [];
          if (r.last_run_at) {
            lastMetaParts.push(`Last run: ${fmtDateTime(r.last_run_at)} (${r.last_status || 'done'})`);
          } else {
            lastMetaParts.push('Never run yet');
          }
          if (r.last_cost !== null && r.last_cost !== undefined) {
            lastMetaParts.push(`Last cost: ${fmtMoney(r.last_cost)}`);
          }
          lastMetaParts.push(`Expected cost: ${r.expected_cost_label}`);

          let controls: HTMLElement;
          if (isComingLater) {
            controls = el(
              'div',
              { class: 'routine-controls' },
              el('span', { class: 'pill pill--idle' }, 'Comes in a later part'),
            );
          } else {
            const toggle = el('input', {
              type: 'checkbox',
              class: 'switch',
              'aria-label': `Switch ${r.name} on or off`,
              checked: r.enabled,
              disabled: !detail.started && !r.enabled,
              onChange: async () => {
                const want = toggle.checked;
                try {
                  await apiFetch(`/api/employees/${encodeURIComponent(id)}/routines/${encodeURIComponent(r.key)}`, {
                    method: 'PATCH',
                    body: { enabled: want },
                  });
                  showToast(want ? `${r.name} switched on.` : `${r.name} switched off.`);
                  await renderEmployee(id, 'routines');
                } catch (err) {
                  toggle.checked = !want;
                  showToast(err instanceof Error ? err.message : 'Could not change routine.', true);
                }
              },
            });

            const editBtn = el(
              'button',
              { type: 'button', class: 'btn btn--sm', onClick: () => openEditRoutineDrawer(r) },
              'Edit',
            );

            const runBtn = el(
              'button',
              {
                type: 'button',
                class: 'btn btn--primary btn--sm',
                disabled: r.running,
                onClick: async () => {
                  runBtn.disabled = true;
                  runBtn.textContent = 'Starting...';
                  try {
                    const res = await apiFetch<{ status: string; reason?: string; chat?: { thread_id?: number } }>(
                      `/api/employees/${encodeURIComponent(id)}/routines/${encodeURIComponent(r.key)}/run`,
                      { method: 'POST', body: {} },
                    );
                    if (res.status === 'skipped') {
                      showToast(res.reason || 'Nothing to do right now. Skipped at zero cost.');
                      await renderEmployee(id, 'routines');
                    } else {
                      showToast(`${r.name} started.`);
                      const tid = res.chat?.thread_id ? String(res.chat.thread_id) : undefined;
                      await renderEmployee(id, 'chats', tid);
                    }
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Could not start routine.', true);
                    runBtn.disabled = false;
                    runBtn.textContent = 'Run now';
                  }
                },
              },
              r.running ? 'Running...' : 'Run now',
            );

            controls = el('div', { class: 'routine-controls' }, toggle, editBtn, runBtn);
          }

          list.append(
            el(
              'li',
              undefined,
              el(
                'div',
                { class: 'row row--routine' },
                el(
                  'div',
                  { class: 'row__main' },
                  el(
                    'strong',
                    undefined,
                    r.name,
                    ' ',
                    r.last_status === 'failed'
                      ? el('span', { class: 'pill pill--err' }, 'Failed')
                      : r.last_status === 'skipped'
                        ? el('span', { class: 'pill pill--idle' }, 'Skipped')
                        : r.running
                          ? el('span', { class: 'pill pill--wait' }, 'Running')
                          : null,
                  ),
                  el('span', { class: 'row__sub' }, r.about),
                  el(
                    'span',
                    { class: 'row__sub' },
                    `Schedule: ${r.days_label} at ${r.run_time}${r.enabled ? ` · Next: ${r.next_run_label}` : ' (off)'}`,
                  ),
                  el('span', { class: 'row__sub' }, lastMetaParts.join(' · ')),
                  r.last_summary ? el('span', { class: 'row__sub' }, r.last_summary) : null,
                  r.last_status === 'failed' && r.last_error
                    ? el('div', { class: 'routine-alert' }, r.last_error)
                    : null,
                ),
                controls,
              ),
            ),
          );
        }
        card.append(list);
        host.append(card);

        // Product Researcher watchlist manager (up to 8 items) right below routines.
        if (detail.note_limits.watch) {
          const watchItems = detail.notes.filter((n) => n.kind === 'watch');
          const watchMax = detail.note_limits.watch.maxCount;
          const realWatchCount = watchItems.filter((n) => !n.is_sample).length;
          const watchInput = el('input', {
            id: 'watchlist-input',
            type: 'text',
            maxlength: String(detail.note_limits.watch.maxChars),
            placeholder: 'Add a product, rival URL, or topic to watch on Mondays...',
          });
          const addWatchBtn = el(
            'button',
            {
              type: 'button',
              class: 'btn btn--primary btn--sm',
              disabled: realWatchCount >= watchMax,
              onClick: async () => {
                if (!watchInput.value.trim()) return;
                try {
                  await apiFetch(`/api/employees/${encodeURIComponent(id)}/notes`, {
                    method: 'POST',
                    body: { kind: 'watch', body: watchInput.value },
                  });
                  watchInput.value = '';
                  showToast('Added to watchlist.');
                  await renderEmployee(id, 'routines');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not add to watchlist.', true);
                }
              },
            },
            'Add',
          );

          const watchCard = el('div', { class: 'card' });
          watchCard.append(
            el(
              'div',
              { class: 'card__head' },
              el('h2', undefined, `Watchlist (${realWatchCount} / ${watchMax})`),
              el('span', { class: 'muted' }, 'An empty watchlist skips Monday runs at zero cost.'),
            ),
            el(
              'div',
              { class: 'update-box' },
              el('div', { class: 'update-box__field' }, el('label', { for: 'watchlist-input', class: 'visually-hidden' }, 'Add watchlist item'), watchInput),
              addWatchBtn,
            ),
          );
          if (!watchItems.length) {
            watchCard.append(el('p', { class: 'empty' }, 'Nothing on the watchlist yet.'));
          } else {
            const wList = el('ul', { class: 'rows' });
            for (const w of watchItems) {
              wList.append(
                el(
                  'li',
                  undefined,
                  el(
                    'div',
                    { class: 'row' },
                    el('div', { class: 'row__main' }, el('strong', undefined, w.body, samplePill(w.is_sample)), el('span', { class: 'row__sub' }, `Saved ${fmtDate(w.at)}`)),
                    el(
                      'div',
                      { class: 'row__side' },
                      el(
                        'button',
                        {
                          type: 'button',
                          class: 'btn btn--danger btn--sm',
                          onClick: async () => {
                            try {
                              await apiFetch(`/api/employees/${encodeURIComponent(id)}/notes/${w.id}`, { method: 'DELETE' });
                              showToast('Removed from watchlist.');
                              await renderEmployee(id, 'routines');
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Could not remove item.', true);
                            }
                          },
                        },
                        'Remove',
                      ),
                    ),
                  ),
                ),
              );
            }
            watchCard.append(wList);
          }
          host.append(watchCard);
        }

        // Show the understood Build bar limits clearly and let the owner edit both numbers directly.
        if (detail.research_limits) {
          const lim = detail.research_limits;
          const daysInput = el('input', {
            id: 'bar-v1-days',
            type: 'number',
            min: '1',
            max: '365',
            step: '1',
            value: String(lim.max_v1_days),
          });
          const costInput = el('input', {
            id: 'bar-monthly-cost',
            type: 'number',
            min: '0',
            max: '10000',
            step: '1',
            value: String(lim.max_monthly_cost),
          });
          const saveBarBtn = el('button', { type: 'submit', class: 'btn btn--primary btn--sm' }, 'Save limits');
          const defaultNotes: string[] = [];
          if (lim.used_default_time) defaultNotes.push('using default 14 days');
          if (lim.used_default_cost) defaultNotes.push('using default $20/month');

          const barForm = el(
            'form',
            {
              class: 'limits-row',
              onSubmit: async (ev) => {
                ev.preventDefault();
                const d = Number(daysInput.value);
                const c = Number(costInput.value);
                if (!Number.isInteger(d) || d < 1 || d > 365) {
                  showToast('Version 1 days must be a whole number from 1 to 365.', true);
                  return;
                }
                if (!Number.isFinite(c) || c < 0 || c > 10000) {
                  showToast('Monthly running cost must be a dollar amount from 0 to 10000.', true);
                  return;
                }
                saveBarBtn.disabled = true;
                try {
                  await apiFetch(`/api/employees/${encodeURIComponent(id)}/setup`, {
                    method: 'PATCH',
                    body: {
                      answers: {
                        v1_time: `${d} days`,
                        running_cost: `$${c} a month`,
                      },
                    },
                  });
                  showToast('Build bar limits saved.');
                  await renderEmployee(id, 'routines');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not save limits.', true);
                  saveBarBtn.disabled = false;
                }
              },
            },
            el('div', undefined, el('label', { for: 'bar-v1-days' }, 'Max days for version 1'), daysInput),
            el('div', undefined, el('label', { for: 'bar-monthly-cost' }, 'Max running cost (USD/month)'), costInput),
            el('div', { class: 'limits-row__btn' }, saveBarBtn),
          );

          host.append(
            el(
              'div',
              { class: 'card' },
              el(
                'div',
                { class: 'card__head' },
                el('h2', undefined, 'Build bar limits'),
                el(
                  'span',
                  { class: 'muted' },
                  `Understood as: up to ${lim.max_v1_days} days, up to ${fmtMoney(lim.max_monthly_cost)}/month${defaultNotes.length ? ` (${defaultNotes.join(', ')})` : ''}.`,
                ),
              ),
              barForm,
            ),
          );
        }
        return;
      }

      if (activeTab === 'memory') {
        const card = el('div', { class: 'card' });
        card.append(
          el(
            'div',
            { class: 'card__head' },
            el('h2', undefined, 'Memory'),
            el('button', { type: 'button', class: 'btn btn--primary btn--sm', onClick: () => openNoteDrawer() }, 'Add note'),
          ),
        );
        if (!detail.notes.length) {
          card.append(el('div', { class: 'empty--box' }, el('h3', undefined, 'No memory notes yet'), el('p', { class: 'muted' }, 'Lessons, preferences, watchlist items, and writing voice notes live here so you can read, edit, or delete them anytime.')));
        } else {
          const list = el('ul', { class: 'rows' });
          for (const n of detail.notes) {
            const label = detail.note_limits[n.kind]?.label || n.kind;
            list.append(
              el(
                'li',
                undefined,
                el(
                  'button',
                  { type: 'button', class: 'row', onClick: () => openNoteDrawer(n) },
                  el('div', { class: 'row__main' }, el('strong', undefined, label, samplePill(n.is_sample)), el('span', { class: 'row__sub' }, n.body)),
                  el('div', { class: 'row__side' }, fmtDate(n.at)),
                ),
              ),
            );
          }
          card.append(list);
        }
        host.append(card);
        return;
      }

      // Activity tab
      const card = el('div', { class: 'card' });
      card.append(
        el('div', { class: 'card__head' }, el('h2', undefined, 'Activity'), el('span', { class: 'muted' }, `Cost this month: ${fmtMoney(detail.month_cost)}`)),
      );
      if (!detail.activity.length) {
        card.append(el('p', { class: 'empty' }, 'No activity logged yet.'));
      } else {
        const list = el('ul', { class: 'rows' });
        for (const a of detail.activity) {
          list.append(
            el(
              'li',
              undefined,
              el(
                'div',
                { class: 'row' },
                el('div', { class: 'row__main' }, el('strong', undefined, a.body, samplePill(a.is_sample)), el('span', { class: 'row__sub' }, a.kind === 'owner' ? 'Your update' : a.kind)),
                el('div', { class: 'row__side' }, fmtDateTime(a.at)),
              ),
            ),
          );
        }
        card.append(list);
      }
      host.append(card);
    }

    clear(view);
    view.append(
      el(
        'div',
        { class: 'emp-head' },
        el(
          'div',
          { class: 'emp-head__id' },
          el('img', { class: 'emp-avatar emp-avatar--lg', src: detail.avatar, alt: '', width: '64', height: '64' }),
          el(
            'div',
            undefined,
            el('h1', undefined, detail.display_name),
            el('p', undefined, detail.display_name !== detail.default_title ? `${detail.default_title} · ${detail.short_role}` : detail.short_role),
          ),
        ),
        el(
          'div',
          { class: 'head__actions' },
          el('span', { class: detail.started ? 'pill pill--active' : 'pill pill--idle' }, detail.started ? 'Started' : 'Not started yet'),
          !detail.started
            ? el('a', { class: 'btn btn--primary', href: `#start/${detail.id}` }, 'Start')
            : el('a', { class: 'btn', href: `#start/${detail.id}` }, 'Edit setup answers'),
        ),
      ),
    );

    if (!detail.claude_configured) view.append(claudeQuietNotice());
    const failedRoutine = detail.routines.find((r) => r.last_status === 'failed');
    if (failedRoutine) {
      view.append(
        el(
          'div',
          { class: 'routine-alert routine-alert--banner' },
          el('strong', undefined, `${failedRoutine.name} failed: `),
          failedRoutine.last_error || 'The last scheduled run failed. Open Routines or Chats to review.',
        ),
      );
    }

    const tabBar = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Employee sections' });
    const tabHost = el('div');

    for (const t of tabs) {
      const btn = el(
        'button',
        {
          type: 'button',
          class: 'tab',
          'aria-pressed': activeTab === t.key ? 'true' : 'false',
          onClick: () => {
            activeTab = t.key;
            for (const other of Array.from(tabBar.querySelectorAll('button'))) {
              other.setAttribute('aria-pressed', other === btn ? 'true' : 'false');
            }
            drawTab(tabHost);
          },
        },
        t.label,
      );
      tabBar.append(btn);
    }

    view.append(tabBar, tabHost);
    drawTab(tabHost);
  }

  /* 5. Settings page */

  async function renderSettings(): Promise<void> {
    const snap = await apiFetch<SettingsSnapshot>('/api/settings');
    clear(view);

    view.append(
      el(
        'div',
        { class: 'head' },
        el('div', undefined, el('h1', undefined, 'Settings'), el('p', undefined, 'Workspace preferences, employee names and pictures, and saved setup answers.')),
        el('div', { class: 'head__actions' }, el('a', { class: 'btn', href: '#setup' }, 'Run guided setup')),
      ),
    );

    const grid = el('div', { class: 'settings-grid' });

    // Card 1: Workspace answers
    const ownerNameInput = el('input', { id: 'set-owner-name', type: 'text', value: snap.general.owner_name, maxlength: '60' });
    const tzInput = el('input', { id: 'set-tz', type: 'text', value: snap.general.timezone });
    const limitInput = el('input', { id: 'set-limit', type: 'number', min: '0', max: '10000', step: '0.01', required: true, value: String(snap.general.monthly_limit) });
    const limitZeroHint = el('p', { class: 'field-hint error', hidden: snap.general.monthly_limit !== 0 }, 'At $0, no Claude runs will start until you raise this limit.');
    limitInput.addEventListener('input', () => {
      limitZeroHint.hidden = limitInput.value.trim() !== '0';
    });
    const profileArea = el('textarea', { id: 'set-profile', rows: '4' });
    profileArea.value = snap.general.owner_profile;
    const neverArea = el('textarea', { id: 'set-never', rows: '3' });
    neverArea.value = snap.general.never_write;

    const wsForm = el(
      'form',
      {
        class: 'form-stack',
        onSubmit: async (ev) => {
          ev.preventDefault();
          const rawLimit = limitInput.value.trim();
          if (!rawLimit) {
            showToast('Monthly limit cannot be empty. Enter a dollar amount from 0 to 10000.', true);
            limitInput.focus();
            return;
          }
          try {
            const saved = await apiFetch<SettingsSnapshot>('/api/settings', {
              method: 'PATCH',
              body: {
                owner_name: ownerNameInput.value,
                timezone: tzInput.value,
                monthly_limit: rawLimit,
                owner_profile: profileArea.value,
                never_write: neverArea.value,
                mark_done: true,
              },
            });
            limitZeroHint.hidden = saved.general.monthly_limit !== 0;
            showToast(
              saved.general.monthly_limit === 0
                ? 'Workspace settings saved. With a $0 limit, no Claude runs will start.'
                : 'Workspace settings saved.',
            );
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Could not save settings.', true);
          }
        },
      },
      el('div', undefined, el('label', { for: 'set-owner-name' }, 'Your name'), ownerNameInput),
      el('div', undefined, el('label', { for: 'set-tz' }, 'Time zone (IANA)'), tzInput, el('p', { class: 'field-hint' }, 'Routines run on this time zone (for example UTC, America/New_York, Europe/London).')),
      el('div', undefined, el('label', { for: 'set-limit' }, 'Monthly AI limit (USD)'), limitInput, el('p', { class: 'field-hint' }, 'Checked before every call to Claude. Also set a hard limit in the Claude Console.'), limitZeroHint),
      el('div', undefined, el('label', { for: 'set-profile' }, 'What you do, who it is for, and proof'), profileArea),
      el('div', undefined, el('label', { for: 'set-never' }, 'Never write list'), neverArea),
      el('div', undefined, el('button', { type: 'submit', class: 'btn btn--primary' }, 'Save workspace settings')),
    );
    grid.append(el('section', { class: 'card' }, el('h2', undefined, 'Workspace'), wsForm));

    // Card 2: Appearance, server keys status, sign out
    const isDark = document.documentElement.dataset.theme === 'dark';
    const themeSwitch = el('input', {
      id: 'theme-toggle',
      type: 'checkbox',
      class: 'switch',
      checked: isDark,
      onChange: () => {
        const dark = themeSwitch.checked;
        if (dark) {
          document.documentElement.dataset.theme = 'dark';
          localStorage.setItem('theme', 'dark');
        } else {
          delete document.documentElement.dataset.theme;
          localStorage.setItem('theme', 'light');
        }
      },
    });
    const signOutBtn = el(
      'button',
      {
        type: 'button',
        class: 'btn btn--danger',
        onClick: async () => {
          await apiFetch('/api/logout', { method: 'POST' });
          location.reload();
        },
      },
      'Sign out',
    );

    grid.append(
      el(
        'section',
        { class: 'card' },
        el('h2', undefined, 'Appearance and server'),
        el(
          'div',
          { class: 'setting-row' },
          el('div', undefined, el('label', { for: 'theme-toggle' }, 'Dark mode'), el('span', { class: 'muted' }, 'Saved in this browser.')),
          themeSwitch,
        ),
        el(
          'div',
          { class: 'setting-row' },
          el('div', undefined, el('strong', undefined, 'Anthropic API key'), el('span', { class: 'muted' }, 'Read from ANTHROPIC_API_KEY in .env only. Never entered in the browser.')),
          el('span', { class: snap.claude_configured ? 'pill pill--active' : 'pill pill--idle' }, snap.claude_configured ? 'Set in .env' : 'Not set'),
        ),
        el(
          'div',
          { class: 'setting-row' },
          el('div', undefined, el('strong', undefined, 'Sending gateway'), el('span', { class: 'muted' }, snap.gateway_problem || 'Optional. Set GATEWAY_URL and GATEWAY_KEY in .env, see docs/gateway.md.')),
          el('span', { class: snap.gateway_configured ? 'pill pill--active' : 'pill pill--idle' }, snap.gateway_configured ? 'Connected' : snap.gateway_problem ? 'Not working' : 'Copy mode'),
        ),
        el(
          'div',
          { class: 'setting-row' },
          el('div', undefined, el('strong', undefined, 'Models'), el('span', { class: 'muted' }, `${snap.models.everyday} (everyday) · ${snap.models.deep} (deep work)`)),
          el('span', { class: 'muted' }, 'settings.json'),
        ),
        el(
          'div',
          { class: 'setting-row' },
          el('div', undefined, el('strong', undefined, 'Session'), el('span', { class: 'muted' }, 'Changing DASHBOARD_PASSWORD signs every browser out.')),
          signOutBtn,
        ),
      ),
    );
    view.append(grid);

    // Employee customization section
    const empCard = el('section', { class: 'card card--spaced' }, el('h2', undefined, 'Employees'));
    for (const emp of snap.employees) {
      const nameInput = el('input', {
        id: `custom-name-${emp.id}`,
        type: 'text',
        value: emp.display_name,
        maxlength: '60',
        class: 'input--narrow',
      });
      const fileInput = el('input', {
        type: 'file',
        accept: 'image/jpeg,image/png,image/webp',
        class: 'visually-hidden',
        id: `avatar-file-${emp.id}`,
        onChange: async () => {
          const file = fileInput.files?.[0];
          if (!file) return;
          try {
            const dataUrl = await prepareSquareAvatar(file);
            await apiFetch(`/api/settings/avatar/${encodeURIComponent(emp.id)}`, {
              method: 'PUT',
              body: { data: dataUrl },
            });
            showToast('Picture updated.');
            await renderSettings();
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Could not upload picture.', true);
          }
        },
      });

      const saveNameBtn = el(
        'button',
        {
          type: 'button',
          class: 'btn btn--sm',
          onClick: async () => {
            try {
              await apiFetch(`/api/employees/${encodeURIComponent(emp.id)}/setup`, {
                method: 'PATCH',
                body: { display_name: nameInput.value },
              });
              showToast('Employee name updated.');
              lastOverview = await apiFetch<TeamOverview>('/api/team');
              updateSidebar(lastOverview, 'settings');
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not save name.', true);
            }
          },
        },
        'Save name',
      );

      empCard.append(
        el(
          'div',
          { class: 'setting-row' },
          el(
            'div',
            { class: 'avatar-edit' },
            el('img', { class: 'emp-avatar', src: emp.avatar, alt: '', width: '44', height: '44' }),
            el(
              'div',
              undefined,
              el('label', { for: `custom-name-${emp.id}` }, emp.default_title),
              el('div', { class: 'head__actions' }, nameInput, saveNameBtn),
            ),
          ),
          el(
            'div',
            { class: 'head__actions' },
            fileInput,
            el('label', { for: `avatar-file-${emp.id}`, class: 'btn btn--sm btn--file' }, 'Upload picture'),
            emp.has_custom_avatar
              ? el(
                  'button',
                  {
                    type: 'button',
                    class: 'btn btn--danger btn--sm',
                    onClick: async () => {
                      await apiFetch(`/api/settings/avatar/${encodeURIComponent(emp.id)}`, { method: 'DELETE' });
                      showToast('Default icon restored.');
                      await renderSettings();
                    },
                  },
                  'Reset',
                )
              : null,
            el('a', { class: 'btn btn--sm', href: `#start/${emp.id}` }, 'Setup answers'),
          ),
        ),
      );
    }
    view.append(empCard);
  }

  /* Router */

  async function route(): Promise<void> {
    if (drawer.open) drawer.close();
    view.classList.add('loading');
    try {
      const overview = await apiFetch<TeamOverview>('/api/team');
      lastOverview = overview;

      const rawHash = location.hash.replace(/^#/, '');
      if (!initialRouteChecked) {
        initialRouteChecked = true;
        if (!rawHash && !overview.setup_done && overview.sample_count === 0) {
          location.hash = '#setup';
          return;
        }
      }

      const parts = rawHash.split('/').filter(Boolean);
      const section = parts[0] || 'team';

      if (section === 'setup') {
        updateSidebar(overview, 'setup');
        await renderGeneralSetup();
      } else if (section === 'settings') {
        updateSidebar(overview, 'settings');
        await renderSettings();
      } else if (section === 'start' && parts[1]) {
        updateSidebar(overview, `employee/${parts[1]}`);
        await renderEmployeeStart(parts[1], parts[2]);
      } else if (section === 'employee' && parts[1]) {
        updateSidebar(overview, `employee/${parts[1]}`);
        await renderEmployee(parts[1], parts[2], parts[3]);
      } else {
        stopPolling();
        updateSidebar(overview, 'team');
        renderTeam(overview);
      }
    } catch (err) {
      clear(view);
      view.append(
        el(
          'div',
          { class: 'card' },
          el('h2', undefined, 'Could not load page'),
          el('p', { class: 'error' }, err instanceof Error ? err.message : 'Unexpected error'),
        ),
      );
    } finally {
      view.classList.remove('loading');
    }
  }

  async function boot(): Promise<void> {
    try {
      brand = await apiFetch<BrandInfo>('/brand.json');
      const logo = document.getElementById('brand-logo') as HTMLImageElement | null;
      const name = document.getElementById('brand-name');
      if (logo && brand.logo) logo.src = brand.logo;
      if (name && brand.name) name.textContent = brand.name;
      if (brand.name) document.title = brand.name;
    } catch {
      // Keep default brand text if /brand.json fails.
    }
    window.addEventListener('hashchange', () => {
      void route();
    });
    await route();
  }

  void boot();
})();
