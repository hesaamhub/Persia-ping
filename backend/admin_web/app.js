'use strict';

// Access token is strictly kept in JS memory (never written to localStorage/sessionStorage)
let accessToken = null;
let currentAdmin = null;
let currentTab = 'overview';

const TAB_TITLES = {
  overview: 'Overview & Launch',
  users: 'Users & Devices',
  orders: 'Orders & Billing',
  plans: 'Plans, Trial & Support',
  servers: 'Server Fleet',
  growth: 'Growth & Remote Config',
  rules: 'Category Rules',
  security: 'Security & Operators',
};

const state = {
  userSearch: '',
  userStatusFilter: 'all',
  orderStatusFilter: 'all',
  serverGroupFilter: 'all',
  auditSearch: '',
};

async function api(path, opts = {}) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
  if (accessToken) {
    headers['Authorization'] = 'Bearer ' + accessToken;
  }
  const res = await fetch('/admin/api' + path, Object.assign({}, opts, { headers }));
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && accessToken) {
      handleLogout();
      toast('Session expired. Please sign in again.', true);
    }
    throw new Error(data.detail || ('HTTP ' + res.status));
  }
  return data;
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
}

function makeBtn(text, cls, onClick, disabled) {
  const b = el('button', text, 'btn ' + (cls || 'btn-secondary'));
  b.type = 'button';
  if (disabled) b.disabled = true;
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

function makeField(labelText, control) {
  const wrap = el('div', null, 'field');
  const lbl = el('label', labelText);
  wrap.appendChild(lbl);
  wrap.appendChild(control);
  return wrap;
}

function makeInput(type, value, placeholder) {
  const inp = document.createElement('input');
  inp.type = type;
  if (value !== undefined && value !== null) inp.value = String(value);
  if (placeholder) inp.placeholder = placeholder;
  return inp;
}

function makeSelect(options, selected) {
  const sel = document.createElement('select');
  options.forEach(([val, label]) => {
    const opt = document.createElement('option');
    opt.value = String(val);
    opt.textContent = label;
    if (String(val) === String(selected)) opt.selected = true;
    sel.appendChild(opt);
  });
  return sel;
}

function makeCheckbox(labelText, checked, disabled) {
  const lbl = el('label', null, 'checkbox-row');
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = Boolean(checked);
  if (disabled) cb.disabled = true;
  lbl.appendChild(cb);
  lbl.appendChild(el('span', labelText));
  return { wrapper: lbl, input: cb };
}

function toast(message, isError) {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const item = el('div', message, isError ? 'toast toast-error' : 'toast');
  stack.appendChild(item);
  setTimeout(() => {
    item.remove();
  }, 3600);
}

function canRole(...allowed) {
  const role = (currentAdmin && currentAdmin.role) || 'super_admin';
  if (role === 'super_admin') return true;
  return allowed.includes(role);
}

function formatNum(n) {
  return Number(n || 0).toLocaleString();
}

function formatDate(iso) {
  if (!iso) return '-';
  return String(iso).slice(0, 10);
}

function formatDateTime(iso) {
  if (!iso) return '-';
  return String(iso).replace('T', ' ').slice(0, 16);
}

function statusClass(status) {
  if (['active', 'paid', 'online', 'yes'].includes(String(status).toLowerCase())) return 'status-ok';
  if (['pending', 'maintenance', 'degraded'].includes(String(status).toLowerCase())) return 'status-warn';
  return 'status-bad';
}

function downloadCsv(filename, headers, rows) {
  const escapeCell = (v) => {
    const s = String(v === undefined || v === null ? '' : v);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  };
  const lines = [headers.map(escapeCell).join(',')];
  rows.forEach((r) => lines.push(r.map(escapeCell).join(',')));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function openModal(title, renderBodyFn) {
  document.getElementById('modalTitle').textContent = title;
  const body = document.getElementById('modalBody');
  body.textContent = '';
  renderBodyFn(body);
  document.getElementById('modalOverlay').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modalOverlay').classList.add('hidden');
}

function setMobileDrawer(open) {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  if (open) {
    sidebar.classList.add('open');
    backdrop.classList.remove('hidden');
  } else {
    sidebar.classList.remove('open');
    backdrop.classList.add('hidden');
  }
}

function syncNavState(tab) {
  document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
    if (btn.dataset.tab === tab) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  document.getElementById('activeSectionTitle').textContent = TAB_TITLES[tab] || tab;
}

function applyTheme(dark) {
  const root = document.documentElement;
  const btn = document.getElementById('themeToggleBtn');
  if (dark) {
    root.classList.add('dark');
    if (btn) btn.textContent = 'Light';
  } else {
    root.classList.remove('dark');
    if (btn) btn.textContent = 'Dark';
  }
  try {
    localStorage.setItem('persiaping_admin_theme', dark ? 'dark' : 'light');
  } catch (_) {
    // Ignore storage unavailability
  }
}

/* ==================== TAB 1: OVERVIEW & LAUNCH ==================== */
async function renderOverview(box) {
  const data = await api('/overview');
  const m = data.metrics;
  const r = data.readiness;
  const readyPct = Math.round((r.score / Math.max(1, r.total)) * 100);

  box.textContent = '';

  const kpiGrid = el('div', null, 'kpi-grid');
  const kpis = [
    {
      label: 'Paid Revenue (Toman)',
      value: formatNum(m.total_paid_revenue_toman) + ' T',
      sub: m.paid_orders + ' settled · ' + m.pending_orders + ' pending',
      tab: 'orders',
    },
    {
      label: 'Active Subscribers',
      value: String(m.active_users),
      sub: m.paid_users + ' paid · ' + m.trial_users + ' trial · ' + m.conversion_rate_pct + '% conv.',
      tab: 'users',
    },
    {
      label: 'Server Fleet Online',
      value: m.online_nodes + ' / ' + m.total_nodes,
      sub: formatNum(m.total_active_tunnels) + ' tunnels · circuit ' + m.upstream_circuit,
      tab: 'servers',
    },
    {
      label: 'Active Promo Codes',
      value: String(m.active_promos),
      sub: m.blocked_users + ' blocked accounts · ' + m.active_plans + ' active plans',
      tab: 'growth',
    },
  ];
  kpis.forEach((k) => {
    const card = el('button', null, 'kpi-card');
    card.type = 'button';
    card.appendChild(el('span', k.label, 'kpi-label'));
    card.appendChild(el('span', k.value, 'kpi-value'));
    card.appendChild(el('span', k.sub, 'kpi-sub'));
    card.addEventListener('click', () => loadTab(k.tab));
    kpiGrid.appendChild(card);
  });
  box.appendChild(kpiGrid);

  const mainGrid = el('div', null, 'grid-3-2');

  // Pre-launch readiness checklist
  const checkCard = el('section', null, 'card');
  const checkHeader = el('div', null, 'card-header');
  const hLeft = el('div');
  hLeft.appendChild(el('h2', 'Pre-Launch Readiness Checklist', 'card-title'));
  hLeft.appendChild(el('p', 'Live checks against your database, billing settings, server fleet, and 2FA status.', 'card-subtitle'));
  checkHeader.appendChild(hLeft);
  const scoreEl = el(
    'span',
    r.score + ' / ' + r.total + ' Ready (' + readyPct + '%)',
    r.score === r.total ? 'status-ok tabular' : 'status-warn tabular'
  );
  checkHeader.appendChild(scoreEl);
  checkCard.appendChild(checkHeader);

  const track = el('div', null, 'progress-track');
  const fill = el('div', null, r.score === r.total ? 'progress-fill complete' : 'progress-fill');
  fill.style.width = readyPct + '%';
  track.appendChild(fill);
  checkCard.appendChild(track);

  const list = el('div', null, 'check-list');
  r.checks.forEach((item) => {
    const row = el('div', null, 'check-row');
    const info = el('div');
    const titleRow = el('div', null, 'row-gap');
    titleRow.appendChild(el('span', item.passed ? 'PASS' : 'TODO', item.passed ? 'status-ok mono' : 'status-warn mono'));
    titleRow.appendChild(el('span', item.title, 'check-title'));
    info.appendChild(titleRow);
    info.appendChild(el('div', item.detail, 'check-detail'));
    row.appendChild(info);
    row.appendChild(makeBtn(item.passed ? 'Inspect' : 'Configure', 'btn-secondary btn-sm', () => loadTab(item.target_tab)));
    list.appendChild(row);
  });
  checkCard.appendChild(list);
  mainGrid.appendChild(checkCard);

  // Recent Audit Activity
  const auditCard = el('section', null, 'card');
  const auditHeader = el('div', null, 'card-header');
  auditHeader.appendChild(el('h2', 'Recent Activity', 'card-title'));
  auditHeader.appendChild(makeBtn('View All', 'btn-secondary btn-sm', () => loadTab('security')));
  auditCard.appendChild(auditHeader);

  if (!data.recent_logs.length) {
    auditCard.appendChild(el('p', 'No audit events recorded yet.', 'muted'));
  } else {
    const logList = el('div', null, 'check-list');
    data.recent_logs.forEach((l) => {
      const row = el('div', null, 'check-row');
      const left = el('div');
      left.appendChild(el('div', l.action, 'check-title mono'));
      left.appendChild(el('div', l.actor_type + ' · ' + (l.target_type || '-') + ' · ' + formatDateTime(l.created_at), 'check-detail'));
      row.appendChild(left);
      logList.appendChild(row);
    });
    auditCard.appendChild(logList);
  }
  mainGrid.appendChild(auditCard);

  box.appendChild(mainGrid);
}

/* ==================== TAB 2: USERS & DEVICES ==================== */
async function openDevicesModal(user) {
  openModal('Devices — ' + user.email, (body) => {
    body.appendChild(el('p', 'Loading bound devices...', 'muted'));
  });
  try {
    const devices = await api('/users/' + user.id + '/devices');
    const body = document.getElementById('modalBody');
    body.textContent = '';
    if (!devices.length) {
      body.appendChild(el('p', 'No devices bound to this account yet.', 'muted'));
      return;
    }
    const wrap = el('div', null, 'table-wrap');
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['Device', 'Platform', 'Slot', 'Status', 'Last Seen', 'Action'].forEach((h) => hr.appendChild(el('th', h)));
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    const canEdit = canRole('operations', 'support');
    devices.forEach((d) => {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', d.device_label));
      tr.appendChild(el('td', d.platform));
      tr.appendChild(el('td', d.slot_index !== null ? '#' + d.slot_index : '-', 'mono'));
      tr.appendChild(el('td', d.is_revoked ? 'revoked' : 'active', d.is_revoked ? 'status-bad' : 'status-ok'));
      tr.appendChild(el('td', formatDateTime(d.last_seen_at), 'mono'));
      const act = document.createElement('td');
      if (!d.is_revoked) {
        act.appendChild(
          makeBtn(
            'Revoke',
            'btn-danger btn-sm',
            async () => {
              try {
                await api('/users/' + user.id + '/devices/' + d.id, { method: 'DELETE' });
                toast('Device revoked.');
                await openDevicesModal(user);
                await loadTab('users');
              } catch (err) {
                toast(err.message, true);
              }
            },
            !canEdit
          )
        );
      } else {
        act.appendChild(el('span', 'Revoked', 'muted'));
      }
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    body.appendChild(wrap);
  } catch (err) {
    const body = document.getElementById('modalBody');
    body.textContent = '';
    body.appendChild(el('div', err.message, 'error-banner'));
  }
}

async function renderUsers(box) {
  const qs = state.userSearch ? '?q=' + encodeURIComponent(state.userSearch) + '&limit=200' : '?limit=200';
  const users = await api('/users' + qs);
  const filtered = users.filter((u) => state.userStatusFilter === 'all' || u.status === state.userStatusFilter);
  const canEdit = canRole('operations', 'support');

  box.textContent = '';

  // Toolbar + Manual Provisioning Form
  const toolbarCard = el('section', null, 'card stack-md');
  const topRow = el('div', null, 'row-between');
  const filterGroup = el('div', null, 'row-gap');

  const searchInp = makeInput('search', state.userSearch, 'Search email...');
  searchInp.style.width = '240px';
  const searchBtn = makeBtn('Search', 'btn-secondary', () => {
    state.userSearch = searchInp.value.trim();
    loadTab('users');
  });
  searchInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      state.userSearch = searchInp.value.trim();
      loadTab('users');
    }
  });

  const seg = el('div', null, 'segmented');
  [
    ['all', 'All (' + users.length + ')'],
    ['active', 'Active'],
    ['blocked', 'Blocked'],
  ].forEach(([val, label]) => {
    const b = el('button', label, state.userStatusFilter === val ? 'active' : '');
    b.type = 'button';
    b.addEventListener('click', () => {
      state.userStatusFilter = val;
      loadTab('users');
    });
    seg.appendChild(b);
  });

  filterGroup.appendChild(searchInp);
  filterGroup.appendChild(searchBtn);
  filterGroup.appendChild(seg);
  topRow.appendChild(filterGroup);

  const actionsGroup = el('div', null, 'row-gap');
  const toggleCreateBtn = makeBtn('Add User', 'btn-primary', null, !canEdit);
  const exportBtn = makeBtn('Export CSV', 'btn-secondary', () => {
    downloadCsv(
      'persiaping-users.csv',
      ['ID', 'Email', 'Status', 'Devices', 'Plan Kind', 'Expires At', 'Risk Score', 'Created At'],
      filtered.map((u) => [
        u.id,
        u.email,
        u.status,
        u.devices_count || 0,
        u.subscription ? u.subscription.kind : 'none',
        u.subscription ? u.subscription.expires_at : '',
        u.risk_score,
        u.created_at,
      ])
    );
    toast('Exported ' + filtered.length + ' user(s) to CSV.');
  });
  actionsGroup.appendChild(exportBtn);
  actionsGroup.appendChild(toggleCreateBtn);
  topRow.appendChild(actionsGroup);
  toolbarCard.appendChild(topRow);

  // Collapsible Add User Form
  const createForm = document.createElement('form');
  createForm.className = 'stack-md hidden';
  const fGrid = el('div', null, 'form-grid-4');
  const emailInp = makeInput('email', '', 'user@example.com');
  emailInp.required = true;
  const daysInp = makeInput('number', '30', 'Days');
  daysInp.min = '0';
  daysInp.max = '365';
  const devInp = makeInput('number', '1', 'Max devices');
  devInp.min = '1';
  devInp.max = '5';
  const gamingSel = makeSelect([['true', 'Include Gaming (1, 6, 7)'], ['false', 'Standard Only (1, 6)']], 'true');
  fGrid.appendChild(makeField('User Email', emailInp));
  fGrid.appendChild(makeField('Initial Subscription Days', daysInp));
  fGrid.appendChild(makeField('Max Devices', devInp));
  fGrid.appendChild(makeField('Server Groups', gamingSel));
  createForm.appendChild(fGrid);
  const submitRow = el('div', null, 'row-gap');
  const submitBtn = el('button', 'Provision User', 'btn btn-primary');
  submitBtn.type = 'submit';
  submitRow.appendChild(submitBtn);
  createForm.appendChild(submitRow);

  createForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/users', {
        method: 'POST',
        body: JSON.stringify({
          email: emailInp.value.trim(),
          days: Number(daysInp.value || 0),
          max_devices: Number(devInp.value || 1),
          include_gaming: gamingSel.value === 'true',
        }),
      });
      toast('User provisioned successfully.');
      await loadTab('users');
    } catch (err) {
      toast(err.message, true);
    }
  });

  toggleCreateBtn.addEventListener('click', () => {
    createForm.classList.toggle('hidden');
  });

  toolbarCard.appendChild(createForm);
  box.appendChild(toolbarCard);

  // Users Table
  const tableCard = el('section', null, 'card');
  if (!filtered.length) {
    const empty = el('div', null, 'empty-state');
    empty.appendChild(el('strong', 'No matching users found'));
    empty.appendChild(el('p', 'Registered app users will appear here automatically, or click "Add User" above to provision one manually.', 'muted'));
    tableCard.appendChild(empty);
  } else {
    const wrap = el('div', null, 'table-wrap');
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['Email', 'Status', 'Plan', 'Expires', 'Devices', 'Risk', 'Actions'].forEach((h) => hr.appendChild(el('th', h)));
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    filtered.forEach((u) => {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', u.email));
      tr.appendChild(el('td', u.status, statusClass(u.status)));
      tr.appendChild(el('td', u.subscription ? u.subscription.kind : 'none'));
      tr.appendChild(el('td', u.subscription ? formatDate(u.subscription.expires_at) : '-', 'mono'));
      tr.appendChild(el('td', String(u.devices_count || 0), 'mono'));
      tr.appendChild(el('td', String(u.risk_score), 'mono'));
      const act = document.createElement('td');
      const actRow = el('div', null, 'row-gap');
      actRow.appendChild(
        makeBtn(
          '+30d',
          'btn-secondary btn-sm',
          async () => {
            try {
              await api('/users/' + u.id + '/extend', {
                method: 'POST',
                body: JSON.stringify({ days: 30, include_gaming: true }),
              });
              toast('Extended ' + u.email + ' by 30 days.');
              await loadTab('users');
            } catch (err) {
              toast(err.message, true);
            }
          },
          !canEdit
        )
      );
      actRow.appendChild(
        makeBtn('Devices', 'btn-secondary btn-sm', () => openDevicesModal(u))
      );
      actRow.appendChild(
        makeBtn(
          u.status === 'blocked' ? 'Unblock' : 'Block',
          u.status === 'blocked' ? 'btn-secondary btn-sm' : 'btn-danger btn-sm',
          async () => {
            try {
              await api('/users/' + u.id + '/block', {
                method: 'POST',
                body: JSON.stringify({ blocked: u.status !== 'blocked' }),
              });
              toast(u.status === 'blocked' ? 'User unblocked.' : 'User blocked.');
              await loadTab('users');
            } catch (err) {
              toast(err.message, true);
            }
          },
          !canEdit
        )
      );
      act.appendChild(actRow);
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    tableCard.appendChild(wrap);
  }
  box.appendChild(tableCard);
}

/* ==================== TAB 3: ORDERS & BILLING ==================== */
async function renderOrders(box) {
  const qs = state.orderStatusFilter !== 'all' ? '?status=' + encodeURIComponent(state.orderStatusFilter) + '&limit=200' : '?limit=200';
  const orders = await api('/orders' + qs);
  const settledTotal = orders.filter((o) => o.status === 'paid').reduce((s, o) => s + Number(o.amount_toman || 0), 0);

  box.textContent = '';

  const bar = el('section', null, 'card row-between');
  const seg = el('div', null, 'segmented');
  [
    ['all', 'All'],
    ['paid', 'Paid'],
    ['pending', 'Pending'],
    ['failed', 'Failed'],
    ['expired', 'Expired'],
  ].forEach(([val, label]) => {
    const b = el('button', label, state.orderStatusFilter === val ? 'active' : '');
    b.type = 'button';
    b.addEventListener('click', () => {
      state.orderStatusFilter = val;
      loadTab('orders');
    });
    seg.appendChild(b);
  });
  bar.appendChild(seg);

  const right = el('div', null, 'row-gap');
  right.appendChild(el('span', 'Settled: ' + formatNum(settledTotal) + ' Toman', 'tabular'));
  right.appendChild(
    makeBtn('Export CSV', 'btn-secondary', () => {
      downloadCsv(
        'persiaping-orders.csv',
        ['Order Code', 'Amount (Toman)', 'Status', 'Gateway', 'Method', 'Card', 'Created', 'Paid At'],
        orders.map((o) => [
          o.order_code,
          o.amount_toman,
          o.status,
          o.gateway_provider,
          o.method || '',
          o.masked_card || '',
          o.created_at,
          o.paid_at || '',
        ])
      );
      toast('Exported ' + orders.length + ' order(s) to CSV.');
    })
  );
  bar.appendChild(right);
  box.appendChild(bar);

  const card = el('section', null, 'card');
  if (!orders.length) {
    const empty = el('div', null, 'empty-state');
    empty.appendChild(el('strong', 'No orders in this filter'));
    empty.appendChild(el('p', 'Checkout orders from Tetra98 payment gateway will appear here in real time.', 'muted'));
    card.appendChild(empty);
  } else {
    const wrap = el('div', null, 'table-wrap');
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['Order Code', 'Amount (Toman)', 'Status', 'Method', 'Masked Card', 'Created'].forEach((h) => hr.appendChild(el('th', h)));
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    orders.forEach((o) => {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', o.order_code, 'mono'));
      tr.appendChild(el('td', formatNum(o.amount_toman), 'mono'));
      tr.appendChild(el('td', o.status, statusClass(o.status)));
      tr.appendChild(el('td', o.method || '-'));
      tr.appendChild(el('td', o.masked_card || '-', 'mono'));
      tr.appendChild(el('td', formatDateTime(o.created_at), 'mono'));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    card.appendChild(wrap);
  }
  box.appendChild(card);
}

/* ==================== TAB 4: PLANS, TRIAL & SUPPORT ==================== */
async function renderPlans(box) {
  const [plans, trial, supportCfg] = await Promise.all([
    api('/plans'),
    api('/settings/trial'),
    api('/settings/support'),
  ]);
  const canFinance = canRole('finance');
  const canTrial = canRole('finance', 'operations');
  const canSupport = canRole('operations', 'support');

  box.textContent = '';

  // Plans Card
  const plansCard = el('section', null, 'card stack-md');
  const pHeader = el('div', null, 'card-header');
  const pLeft = el('div');
  pLeft.appendChild(el('h2', 'Subscription Plans (Toman)', 'card-title'));
  pLeft.appendChild(el('p', 'Prices and active status apply immediately to new checkout orders in the mobile app.', 'card-subtitle'));
  pHeader.appendChild(pLeft);
  const toggleAddPlanBtn = makeBtn('New Plan', 'btn-primary', null, !canFinance);
  pHeader.appendChild(toggleAddPlanBtn);
  plansCard.appendChild(pHeader);

  // New Plan Form
  const addPlanForm = document.createElement('form');
  addPlanForm.className = 'stack-md hidden';
  const pg1 = el('div', null, 'form-grid-3');
  const codeInp = makeInput('text', '', 'e.g. quarterly_unlimited_2');
  codeInp.required = true;
  const nameEnInp = makeInput('text', '', 'Quarterly Unlimited — 2 Users');
  nameEnInp.required = true;
  const nameFaInp = makeInput('text', '', 'سه‌ماهه نامحدود — ۲ کاربره');
  nameFaInp.required = true;
  pg1.appendChild(makeField('Plan Code', codeInp));
  pg1.appendChild(makeField('English Name', nameEnInp));
  pg1.appendChild(makeField('Persian Name', nameFaInp));

  const pg2 = el('div', null, 'form-grid-3');
  const durInp = makeInput('number', '90');
  durInp.min = '1';
  const maxDevInp = makeInput('number', '2');
  maxDevInp.min = '1';
  maxDevInp.max = '5';
  const priceInp = makeInput('number', '790000');
  priceInp.min = '1000';
  pg2.appendChild(makeField('Duration (Days)', durInp));
  pg2.appendChild(makeField('Max Devices', maxDevInp));
  pg2.appendChild(makeField('Price (Toman)', priceInp));

  addPlanForm.appendChild(pg1);
  addPlanForm.appendChild(pg2);
  const addPlanSubmit = el('button', 'Create Plan', 'btn btn-primary');
  addPlanSubmit.type = 'submit';
  addPlanForm.appendChild(el('div', null, 'row-gap')).appendChild(addPlanSubmit);

  addPlanForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/plans', {
        method: 'POST',
        body: JSON.stringify({
          code: codeInp.value.trim(),
          name_en: nameEnInp.value.trim(),
          name_fa: nameFaInp.value.trim(),
          duration_days: Number(durInp.value),
          max_devices: Number(maxDevInp.value),
          price_toman: Number(priceInp.value),
          group_ids: [1, 6, 7],
          is_active: true,
        }),
      });
      toast('Plan created.');
      await loadTab('plans');
    } catch (err) {
      toast(err.message, true);
    }
  });
  toggleAddPlanBtn.addEventListener('click', () => addPlanForm.classList.toggle('hidden'));
  plansCard.appendChild(addPlanForm);

  const pWrap = el('div', null, 'table-wrap');
  const pTable = document.createElement('table');
  const pHead = document.createElement('thead');
  const pHr = document.createElement('tr');
  ['Plan', 'Duration', 'Devices', 'Status', 'Price (Toman)', 'Actions'].forEach((h) => pHr.appendChild(el('th', h)));
  pHead.appendChild(pHr);
  pTable.appendChild(pHead);
  const pBody = document.createElement('tbody');
  plans.forEach((p) => {
    const tr = document.createElement('tr');
    const titleTd = document.createElement('td');
    titleTd.appendChild(el('div', p.name_en, 'check-title'));
    titleTd.appendChild(el('div', p.name_fa + ' · ' + p.code, 'check-detail'));
    tr.appendChild(titleTd);
    tr.appendChild(el('td', p.duration_days + 'd', 'mono'));
    tr.appendChild(el('td', String(p.max_devices), 'mono'));
    tr.appendChild(el('td', p.is_active ? 'active' : 'paused', p.is_active ? 'status-ok' : 'status-warn'));

    const priceTd = document.createElement('td');
    const inp = makeInput('number', p.price_toman);
    inp.style.width = '140px';
    inp.disabled = !canFinance;
    priceTd.appendChild(inp);
    tr.appendChild(priceTd);

    const actTd = document.createElement('td');
    const actRow = el('div', null, 'row-gap');
    actRow.appendChild(
      makeBtn(
        'Save Price',
        'btn-primary btn-sm',
        async () => {
          try {
            await api('/plans/' + p.id, {
              method: 'PUT',
              body: JSON.stringify({ price_toman: Number(inp.value) }),
            });
            toast('Updated price for ' + p.name_en + '.');
            await loadTab('plans');
          } catch (err) {
            toast(err.message, true);
          }
        },
        !canFinance
      )
    );
    actRow.appendChild(
      makeBtn(
        p.is_active ? 'Pause' : 'Activate',
        'btn-secondary btn-sm',
        async () => {
          try {
            await api('/plans/' + p.id, {
              method: 'PUT',
              body: JSON.stringify({ is_active: !p.is_active }),
            });
            toast(p.is_active ? 'Plan paused.' : 'Plan activated.');
            await loadTab('plans');
          } catch (err) {
            toast(err.message, true);
          }
        },
        !canFinance
      )
    );
    actTd.appendChild(actRow);
    tr.appendChild(actTd);
    pBody.appendChild(tr);
  });
  pTable.appendChild(pBody);
  pWrap.appendChild(pTable);
  plansCard.appendChild(pWrap);
  box.appendChild(plansCard);

  // Trial + Support 2-column row
  const lowerGrid = el('div', null, 'grid-2');

  const trialCard = el('section', null, 'card stack-md');
  trialCard.appendChild(el('h2', 'Trial & Free Tier Settings (Groups 1 & 6 Only)', 'card-title'));
  trialCard.appendChild(el('p', 'Phase 1 runs for Trial Duration at Trial Daily Quota, then moves active users to the Post-Trial Free Allowance. Gaming Group 7 is strictly excluded.', 'card-subtitle'));
  const tEnabled = makeCheckbox('Enable free trial for new verified users', trial.trial_enabled, !canTrial);
  const tNoLogs = makeCheckbox('Show No-Logs claim on onboarding slide', trial.show_no_logs_claim, !canTrial);
  const tGrid = el('div', null, 'form-grid-3');
  const dInp = makeInput('number', trial.trial_days);
  dInp.min = '1';
  dInp.max = '30';
  dInp.disabled = !canTrial;
  const dailyInp = makeInput('number', trial.trial_daily_mb);
  dailyInp.min = '100';
  dailyInp.max = '102400';
  dailyInp.disabled = !canTrial;
  const postInp = makeInput('number', trial.post_trial_daily_mb);
  postInp.min = '10';
  postInp.max = '10240';
  postInp.disabled = !canTrial;
  tGrid.appendChild(makeField('Trial Duration (Days)', dInp));
  tGrid.appendChild(makeField('Trial Daily Quota (MiB/day)', dailyInp));
  tGrid.appendChild(makeField('Post-Trial Free Allowance (MiB/day)', postInp));
  trialCard.appendChild(tEnabled.wrapper);
  trialCard.appendChild(tNoLogs.wrapper);
  trialCard.appendChild(tGrid);
  trialCard.appendChild(
    el('div', null, 'row-gap')
  ).appendChild(
    makeBtn(
      'Save Trial Settings',
      'btn-primary',
      async () => {
        try {
          await api('/settings/trial', {
            method: 'PUT',
            body: JSON.stringify({
              trial_enabled: tEnabled.input.checked,
              trial_days: Number(dInp.value),
              trial_daily_mb: Number(dailyInp.value),
              post_trial_daily_mb: Number(postInp.value),
              show_no_logs_claim: tNoLogs.input.checked,
            }),
          });
          toast('Trial settings saved.');
          await loadTab('plans');
        } catch (err) {
          toast(err.message, true);
        }
      },
      !canTrial
    )
  );
  lowerGrid.appendChild(trialCard);

  const supCard = el('section', null, 'card stack-md');
  supCard.appendChild(el('h2', 'Telegram Support Link', 'card-title'));
  supCard.appendChild(el('p', 'Returned by GET /v1/me and opened by the in-app Support button.', 'card-subtitle'));
  const supInp = makeInput('url', supportCfg.support_telegram_url || '', 'https://t.me/YourSupportHandle');
  supInp.disabled = !canSupport;
  supCard.appendChild(makeField('Support Telegram URL', supInp));
  supCard.appendChild(el('div', null, 'row-gap')).appendChild(
    makeBtn(
      'Save Support Link',
      'btn-primary',
      async () => {
        try {
          await api('/settings/support', {
            method: 'PUT',
            body: JSON.stringify({ support_telegram_url: supInp.value.trim() }),
          });
          toast('Telegram support link saved.');
          await loadTab('plans');
        } catch (err) {
          toast(err.message, true);
        }
      },
      !canSupport
    )
  );
  lowerGrid.appendChild(supCard);

  box.appendChild(lowerGrid);
}

/* ==================== TAB 5: SERVER FLEET ==================== */
async function renderServers(box) {
  const qs = state.serverGroupFilter !== 'all' ? '?group_id=' + state.serverGroupFilter : '';
  const nodes = await api('/servers' + qs);
  const canOps = canRole('operations');

  box.textContent = '';

  const bar = el('section', null, 'card stack-md');
  const topRow = el('div', null, 'row-between');
  const seg = el('div', null, 'segmented');
  [
    ['all', 'All Groups'],
    ['1', 'Group 1 · Standard'],
    ['6', 'Group 6 · Iran Gateway'],
    ['7', 'Group 7 · Gaming'],
  ].forEach(([val, label]) => {
    const b = el('button', label, String(state.serverGroupFilter) === val ? 'active' : '');
    b.type = 'button';
    b.addEventListener('click', () => {
      state.serverGroupFilter = val;
      loadTab('servers');
    });
    seg.appendChild(b);
  });
  topRow.appendChild(seg);

  const right = el('div', null, 'row-gap');
  right.appendChild(
    makeBtn(
      'Probe Upstream Panel',
      'btn-secondary',
      async () => {
        try {
          const res = await api('/servers/probe', { method: 'POST' });
          toast('Probe status: ' + res.status + ' (' + res.probed_servers + ' servers, circuit ' + res.circuit + ')');
        } catch (err) {
          toast(err.message, true);
        }
      },
      !canOps
    )
  );
  const toggleAddBtn = makeBtn('Add Server Node', 'btn-primary', null, !canOps);
  right.appendChild(toggleAddBtn);
  topRow.appendChild(right);
  bar.appendChild(topRow);

  // Add Server Node Form
  const form = document.createElement('form');
  form.className = 'stack-md hidden';
  const g1 = el('div', null, 'form-grid-4');
  const ccInp = makeInput('text', 'DE', 'DE');
  ccInp.maxLength = 4;
  ccInp.required = true;
  const countryInp = makeInput('text', 'Germany', 'Germany');
  countryInp.required = true;
  const cityInp = makeInput('text', 'Frankfurt', 'Frankfurt');
  cityInp.required = true;
  const grpSel = makeSelect([['1', 'Group 1 · Standard'], ['6', 'Group 6 · Iran Gateway'], ['7', 'Group 7 · Gaming']], '1');
  g1.appendChild(makeField('Country Code', ccInp));
  g1.appendChild(makeField('Country', countryInp));
  g1.appendChild(makeField('City', cityInp));
  g1.appendChild(makeField('Group', grpSel));

  const g2 = el('div', null, 'form-grid-4');
  const protoSel = makeSelect(
    [['VLESS Reality', 'VLESS Reality'], ['Trojan TLS', 'Trojan TLS'], ['WireGuard', 'WireGuard'], ['Hysteria2', 'Hysteria2']],
    'VLESS Reality'
  );
  const hostInp = makeInput('text', '', 'de-fra-01.edge.persiaping.net');
  hostInp.required = true;
  const pingInp = makeInput('number', '42');
  const maxTunInp = makeInput('number', '800');
  g2.appendChild(makeField('Protocol', protoSel));
  g2.appendChild(makeField('Hostname', hostInp));
  g2.appendChild(makeField('Ping (ms)', pingInp));
  g2.appendChild(makeField('Max Tunnels', maxTunInp));

  form.appendChild(g1);
  form.appendChild(g2);
  const submitNodeBtn = el('button', 'Save Server Node', 'btn btn-primary');
  submitNodeBtn.type = 'submit';
  form.appendChild(el('div', null, 'row-gap')).appendChild(submitNodeBtn);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/servers', {
        method: 'POST',
        body: JSON.stringify({
          country_code: ccInp.value.trim().toUpperCase(),
          country_en: countryInp.value.trim(),
          city_en: cityInp.value.trim(),
          group_id: Number(grpSel.value),
          protocol: protoSel.value,
          host: hostInp.value.trim(),
          ping_ms: Number(pingInp.value || 40),
          max_tunnels: Number(maxTunInp.value || 800),
        }),
      });
      toast('Server node added.');
      await loadTab('servers');
    } catch (err) {
      toast(err.message, true);
    }
  });
  toggleAddBtn.addEventListener('click', () => form.classList.toggle('hidden'));
  bar.appendChild(form);
  box.appendChild(bar);

  const listCard = el('section', null, 'card');
  if (!nodes.length) {
    const empty = el('div', null, 'empty-state');
    empty.appendChild(el('strong', 'No server nodes tracked yet'));
    empty.appendChild(el('p', 'Add your VPN edge nodes above or probe your upstream Marzban/PasarGuard panel.', 'muted'));
    listCard.appendChild(empty);
  } else {
    const wrap = el('div', null, 'table-wrap');
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['Location', 'Host', 'Group', 'Protocol', 'Ping', 'Status', 'Actions'].forEach((h) => hr.appendChild(el('th', h)));
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    const cycleNext = { online: 'maintenance', maintenance: 'degraded', degraded: 'online' };
    nodes.forEach((n) => {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', n.country_code + ' · ' + n.country_en + ' / ' + n.city_en));
      tr.appendChild(el('td', n.host, 'mono'));
      tr.appendChild(el('td', 'G' + n.group_id, 'mono'));
      tr.appendChild(el('td', n.protocol));
      tr.appendChild(el('td', n.ping_ms + ' ms', 'mono'));
      tr.appendChild(el('td', n.status, statusClass(n.status)));
      const act = document.createElement('td');
      const actRow = el('div', null, 'row-gap');
      actRow.appendChild(
        makeBtn(
          'Set ' + (cycleNext[n.status] || 'online'),
          'btn-secondary btn-sm',
          async () => {
            try {
              await api('/servers/' + n.id, {
                method: 'PATCH',
                body: JSON.stringify({ status: cycleNext[n.status] || 'online' }),
              });
              toast('Updated node status.');
              await loadTab('servers');
            } catch (err) {
              toast(err.message, true);
            }
          },
          !canOps
        )
      );
      actRow.appendChild(
        makeBtn(
          'Delete',
          'btn-danger btn-sm',
          async () => {
            try {
              await api('/servers/' + n.id, { method: 'DELETE' });
              toast('Removed server node.');
              await loadTab('servers');
            } catch (err) {
              toast(err.message, true);
            }
          },
          !canOps
        )
      );
      act.appendChild(actRow);
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    listCard.appendChild(wrap);
  }
  box.appendChild(listCard);
}

/* ==================== TAB 6: GROWTH & REMOTE CONFIG ==================== */
async function renderGrowth(box) {
  const [promos, cfg] = await Promise.all([api('/promos'), api('/settings/remote-config')]);
  const canPromos = canRole('finance', 'operations');
  const canRemote = canRole('operations');

  box.textContent = '';
  const grid = el('div', null, 'grid-2');

  // Promo Codes Card
  const promoCard = el('section', null, 'card stack-md');
  promoCard.appendChild(el('h2', 'Discount & Gift Promo Codes', 'card-title'));
  promoCard.appendChild(el('p', 'Create launch discount codes or bonus subscription day vouchers.', 'card-subtitle'));

  const pForm = document.createElement('form');
  pForm.className = 'stack-md';
  const pf1 = el('div', null, 'form-grid-2');
  const codeInp = makeInput('text', '', 'e.g. LAUNCH25');
  codeInp.required = true;
  codeInp.disabled = !canPromos;
  const kindSel = makeSelect([['percent', 'Percentage Off (%)'], ['bonus_days', 'Bonus Days (+d)']], 'percent');
  kindSel.disabled = !canPromos;
  pf1.appendChild(makeField('Code', codeInp));
  pf1.appendChild(makeField('Type', kindSel));

  const pf2 = el('div', null, 'form-grid-3');
  const valInp = makeInput('number', '25');
  valInp.min = '1';
  valInp.max = '90';
  valInp.disabled = !canPromos;
  const maxInp = makeInput('number', '250');
  maxInp.min = '1';
  maxInp.disabled = !canPromos;
  const expInp = makeInput('date', '2027-03-30');
  expInp.disabled = !canPromos;
  pf2.appendChild(makeField('Value (% or Days)', valInp));
  pf2.appendChild(makeField('Max Uses', maxInp));
  pf2.appendChild(makeField('Expires (optional)', expInp));

  pForm.appendChild(pf1);
  pForm.appendChild(pf2);
  const pSubmit = el('button', 'Create Promo Code', 'btn btn-primary');
  pSubmit.type = 'submit';
  pSubmit.disabled = !canPromos;
  pForm.appendChild(el('div', null, 'row-gap')).appendChild(pSubmit);

  pForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const expiresVal = expInp.value ? expInp.value + 'T23:59:59Z' : null;
      await api('/promos', {
        method: 'POST',
        body: JSON.stringify({
          code: codeInp.value.trim().toUpperCase(),
          kind: kindSel.value,
          value: Number(valInp.value),
          max_uses: Number(maxInp.value),
          expires_at: expiresVal,
          is_active: true,
        }),
      });
      toast('Promo code created.');
      await loadTab('growth');
    } catch (err) {
      toast(err.message, true);
    }
  });
  promoCard.appendChild(pForm);
  promoCard.appendChild(el('div', null, 'divider'));

  if (!promos.length) {
    promoCard.appendChild(el('p', 'No promo codes created yet.', 'muted'));
  } else {
    const wrap = el('div', null, 'table-wrap');
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['Code', 'Reward', 'Usage', 'Status', 'Actions'].forEach((h) => hr.appendChild(el('th', h)));
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    promos.forEach((p) => {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', p.code, 'mono'));
      tr.appendChild(el('td', p.kind === 'percent' ? p.value + '% off' : '+' + p.value + ' days'));
      tr.appendChild(el('td', p.used_count + ' / ' + p.max_uses, 'mono'));
      tr.appendChild(el('td', p.is_active ? 'active' : 'paused', p.is_active ? 'status-ok' : 'status-warn'));
      const act = document.createElement('td');
      const actRow = el('div', null, 'row-gap');
      actRow.appendChild(
        makeBtn(
          p.is_active ? 'Pause' : 'Resume',
          'btn-secondary btn-sm',
          async () => {
            try {
              await api('/promos/' + p.id, {
                method: 'PATCH',
                body: JSON.stringify({ is_active: !p.is_active }),
              });
              toast('Promo updated.');
              await loadTab('growth');
            } catch (err) {
              toast(err.message, true);
            }
          },
          !canPromos
        )
      );
      actRow.appendChild(
        makeBtn(
          'Delete',
          'btn-danger btn-sm',
          async () => {
            try {
              await api('/promos/' + p.id, { method: 'DELETE' });
              toast('Promo deleted.');
              await loadTab('growth');
            } catch (err) {
              toast(err.message, true);
            }
          },
          !canPromos
        )
      );
      act.appendChild(actRow);
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    promoCard.appendChild(wrap);
  }
  grid.appendChild(promoCard);

  // Remote Config & Kill-Switch Card
  const cfgCard = el('section', null, 'card stack-md');
  cfgCard.appendChild(el('h2', 'App Remote Config & Kill-Switch', 'card-title'));
  cfgCard.appendChild(el('p', 'Control minimum Android app version, maintenance mode, and in-app broadcast notices.', 'card-subtitle'));

  const cForm = document.createElement('form');
  cForm.className = 'stack-md';
  const vGrid = el('div', null, 'form-grid-2');
  const minVerInp = makeInput('text', cfg.min_supported_version || '1.0.0');
  minVerInp.disabled = !canRemote;
  const latVerInp = makeInput('text', cfg.latest_version || '1.0.0');
  latVerInp.disabled = !canRemote;
  vGrid.appendChild(makeField('Min Supported Version', minVerInp));
  vGrid.appendChild(makeField('Latest Version', latVerInp));
  cForm.appendChild(vGrid);

  const emailOtpCb = makeCheckbox('Enable Email OTP Login in Android App (requires SMTP)', Boolean(cfg.email_otp_enabled), !canRemote);
  const forceCb = makeCheckbox('Force update below minimum version', cfg.force_update, !canRemote);
  const maintCb = makeCheckbox('Enable Maintenance Mode (Kill-Switch)', cfg.maintenance_mode, !canRemote);
  const bannerCb = makeCheckbox('Show Broadcast Banner in App', cfg.broadcast_banner_enabled, !canRemote);
  cForm.appendChild(emailOtpCb.wrapper);
  cForm.appendChild(forceCb.wrapper);
  cForm.appendChild(maintCb.wrapper);

  const maintMsg = makeInput('text', cfg.maintenance_message || '', 'Scheduled maintenance notice...');
  maintMsg.disabled = !canRemote;
  cForm.appendChild(makeField('Maintenance Message', maintMsg));

  cForm.appendChild(bannerCb.wrapper);
  const bFa = makeInput('text', cfg.broadcast_banner_fa || '', 'متن اطلاعیه فارسی...');
  bFa.disabled = !canRemote;
  const bEn = makeInput('text', cfg.broadcast_banner_en || '', 'English broadcast message...');
  bEn.disabled = !canRemote;
  cForm.appendChild(makeField('Broadcast Banner (Persian)', bFa));
  cForm.appendChild(makeField('Broadcast Banner (English)', bEn));

  const saveCfgBtn = el('button', 'Save Remote Config', 'btn btn-primary');
  saveCfgBtn.type = 'submit';
  saveCfgBtn.disabled = !canRemote;
  cForm.appendChild(el('div', null, 'row-gap')).appendChild(saveCfgBtn);

  cForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/settings/remote-config', {
        method: 'PUT',
        body: JSON.stringify({
          email_otp_enabled: emailOtpCb.input.checked,
          min_supported_version: minVerInp.value.trim(),
          latest_version: latVerInp.value.trim(),
          force_update: forceCb.input.checked,
          maintenance_mode: maintCb.input.checked,
          maintenance_message: maintMsg.value.trim(),
          broadcast_banner_enabled: bannerCb.input.checked,
          broadcast_banner_fa: bFa.value.trim(),
          broadcast_banner_en: bEn.value.trim(),
        }),
      });
      toast('Remote config saved.');
      await loadTab('growth');
    } catch (err) {
      toast(err.message, true);
    }
  });
  cfgCard.appendChild(cForm);
  grid.appendChild(cfgCard);

  box.appendChild(grid);
}

/* ==================== TAB 7: CATEGORY RULES & NORMALIZER ==================== */
async function renderRules(box) {
  const rules = await api('/category-rules');
  const canOps = canRole('operations');

  box.textContent = '';

  const rulesCard = el('section', null, 'card stack-md');
  const header = el('div', null, 'card-header');
  const hLeft = el('div');
  hLeft.appendChild(el('h2', 'Server Normalization Category Rules', 'card-title'));
  hLeft.appendChild(el('p', 'Rules map raw upstream panel tags into clean app categories (Disruption, Gaming, Iran, Streaming).', 'card-subtitle'));
  header.appendChild(hLeft);
  const toggleBtn = makeBtn('Add Rule', 'btn-primary', null, !canOps);
  header.appendChild(toggleBtn);
  rulesCard.appendChild(header);

  // Create Rule Form
  const rForm = document.createElement('form');
  rForm.className = 'stack-md hidden';
  const rg1 = el('div', null, 'form-grid-3');
  const slugInp = makeInput('text', '', 'e.g. streaming');
  slugInp.required = true;
  const enInp = makeInput('text', '', 'Streaming');
  enInp.required = true;
  const faInp = makeInput('text', '', 'استریم');
  faInp.required = true;
  rg1.appendChild(makeField('Category Slug', slugInp));
  rg1.appendChild(makeField('English Name', enInp));
  rg1.appendChild(makeField('Persian Name', faInp));

  const rg2 = el('div', null, 'form-grid-4');
  const mType = makeSelect([['regex', 'Regex'], ['group_id', 'Group ID'], ['compound_flags', 'Compound Flags']], 'regex');
  const mVal = makeInput('text', '', '(?i)netflix|youtube');
  mVal.required = true;
  const prioInp = makeInput('number', '75');
  const sortInp = makeInput('number', '6');
  rg2.appendChild(makeField('Match Type', mType));
  rg2.appendChild(makeField('Match Value', mVal));
  rg2.appendChild(makeField('Priority', prioInp));
  rg2.appendChild(makeField('Sort Order', sortInp));

  rForm.appendChild(rg1);
  rForm.appendChild(rg2);
  const addRuleSubmit = el('button', 'Create Rule', 'btn btn-primary');
  addRuleSubmit.type = 'submit';
  rForm.appendChild(el('div', null, 'row-gap')).appendChild(addRuleSubmit);

  rForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/category-rules', {
        method: 'POST',
        body: JSON.stringify({
          category_slug: slugInp.value.trim().toLowerCase(),
          name_en: enInp.value.trim(),
          name_fa: faInp.value.trim(),
          match_type: mType.value,
          match_value: mVal.value.trim(),
          priority: Number(prioInp.value || 50),
          sort_order: Number(sortInp.value || 10),
          is_active: true,
        }),
      });
      toast('Category rule created.');
      await loadTab('rules');
    } catch (err) {
      toast(err.message, true);
    }
  });
  toggleBtn.addEventListener('click', () => rForm.classList.toggle('hidden'));
  rulesCard.appendChild(rForm);

  const wrap = el('div', null, 'table-wrap');
  const table = document.createElement('table');
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  ['Category', 'Match Type', 'Match Value', 'Priority', 'Status', 'Actions'].forEach((h) => hr.appendChild(el('th', h)));
  thead.appendChild(hr);
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  rules.forEach((r) => {
    const tr = document.createElement('tr');
    tr.appendChild(el('td', r.category_slug + ' (' + r.name_en + ' / ' + r.name_fa + ')'));
    tr.appendChild(el('td', r.match_type, 'mono'));
    tr.appendChild(el('td', r.match_value, 'mono'));
    tr.appendChild(el('td', String(r.priority), 'mono'));
    tr.appendChild(el('td', r.is_active ? 'active' : 'paused', r.is_active ? 'status-ok' : 'status-warn'));
    const act = document.createElement('td');
    const actRow = el('div', null, 'row-gap');
    actRow.appendChild(
      makeBtn(
        r.is_active ? 'Disable' : 'Enable',
        'btn-secondary btn-sm',
        async () => {
          try {
            await api('/category-rules/' + r.id, {
              method: 'PUT',
              body: JSON.stringify({
                category_slug: r.category_slug,
                name_fa: r.name_fa,
                name_en: r.name_en,
                subtitle_fa: r.subtitle_fa,
                subtitle_en: r.subtitle_en,
                match_type: r.match_type,
                match_value: r.match_value,
                priority: r.priority,
                sort_order: r.sort_order,
                is_active: !r.is_active,
              }),
            });
            toast('Rule updated.');
            await loadTab('rules');
          } catch (err) {
            toast(err.message, true);
          }
        },
        !canOps
      )
    );
    actRow.appendChild(
      makeBtn(
        'Delete',
        'btn-danger btn-sm',
        async () => {
          try {
            await api('/category-rules/' + r.id, { method: 'DELETE' });
            toast('Category rule deleted.');
            await loadTab('rules');
          } catch (err) {
            toast(err.message, true);
          }
        },
        !canOps
      )
    );
    act.appendChild(actRow);
    tr.appendChild(act);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  wrap.appendChild(table);
  rulesCard.appendChild(wrap);
  box.appendChild(rulesCard);

  // Live Normalizer Dry-Run Preview
  const prevCard = el('section', null, 'card stack-md');
  prevCard.appendChild(el('h2', 'Normalizer Dry-Run Preview', 'card-title'));
  prevCard.appendChild(el('p', 'Test active database category rules against sample raw panel server tags.', 'card-subtitle'));
  const sampleArea = document.createElement('textarea');
  sampleArea.className = 'mono';
  sampleArea.value = JSON.stringify(
    [
      { group_id: 1, tag: '🇩🇪 Germany Frankfurt #1' },
      { group_id: 1, tag: '🇮🇷🇩🇪 Disruption Relay' },
      { group_id: 7, tag: '🇳🇱 Gaming Low-Ping' },
      { group_id: 6, tag: '🇮🇷 Tehran Direct Gateway' },
    ],
    null,
    2
  );
  const outPre = el('pre', 'Click "Run Preview" to test rules against these samples.', 'code-preview');
  const runBtn = makeBtn('Run Preview', 'btn-primary', async () => {
    try {
      const parsed = JSON.parse(sampleArea.value);
      const res = await api('/normalizer/preview', { method: 'POST', body: JSON.stringify(parsed) });
      outPre.textContent = JSON.stringify(res, null, 2);
    } catch (err) {
      outPre.textContent = 'Error: ' + err.message;
    }
  });
  prevCard.appendChild(sampleArea);
  prevCard.appendChild(el('div', null, 'row-gap')).appendChild(runBtn);
  prevCard.appendChild(outPre);
  box.appendChild(prevCard);
}

/* ==================== TAB 8: SECURITY, OPERATORS & AUDIT LOG ==================== */
async function renderSecurity(box) {
  const qs = state.auditSearch ? '?q=' + encodeURIComponent(state.auditSearch) + '&limit=150' : '?limit=150';
  const [operators, policy, logs] = await Promise.all([
    api('/operators'),
    api('/settings/security'),
    api('/audit-logs' + qs),
  ]);
  const isSuperAdmin = canRole();

  box.textContent = '';

  const topGrid = el('div', null, 'grid-2');

  // Operators & RBAC Card
  const opCard = el('section', null, 'card stack-md');
  opCard.appendChild(el('h2', 'Operators & Access Control (RBAC)', 'card-title'));
  opCard.appendChild(el('p', 'Super Admins can invite team operators with scoped roles. Every operator must enroll TOTP 2FA on first sign-in.', 'card-subtitle'));

  const opForm = document.createElement('form');
  opForm.className = 'stack-md';
  const og1 = el('div', null, 'form-grid-2');
  const uInp = makeInput('text', '', 'ops_mina');
  uInp.required = true;
  uInp.disabled = !isSuperAdmin;
  const eInp = makeInput('email', '', 'mina@persiaping.app');
  eInp.disabled = !isSuperAdmin;
  og1.appendChild(makeField('Username', uInp));
  og1.appendChild(makeField('Email (optional)', eInp));

  const og2 = el('div', null, 'form-grid-2');
  const roleSel = makeSelect(
    [
      ['super_admin', 'Super Admin'],
      ['operations', 'Operations'],
      ['finance', 'Finance'],
      ['support', 'Support'],
    ],
    'support'
  );
  roleSel.disabled = !isSuperAdmin;
  const passInp = makeInput('password', '', 'Min 10 characters');
  passInp.minLength = 10;
  passInp.required = true;
  passInp.disabled = !isSuperAdmin;
  og2.appendChild(makeField('Role', roleSel));
  og2.appendChild(makeField('Initial Password', passInp));

  opForm.appendChild(og1);
  opForm.appendChild(og2);
  const addOpSubmit = el('button', 'Create Operator', 'btn btn-primary');
  addOpSubmit.type = 'submit';
  addOpSubmit.disabled = !isSuperAdmin;
  opForm.appendChild(el('div', null, 'row-gap')).appendChild(addOpSubmit);

  opForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/operators', {
        method: 'POST',
        body: JSON.stringify({
          username: uInp.value.trim(),
          email: eInp.value.trim() || null,
          role: roleSel.value,
          password: passInp.value,
        }),
      });
      toast('Operator created. They must enroll 2FA on first sign-in.');
      await loadTab('security');
    } catch (err) {
      toast(err.message, true);
    }
  });
  opCard.appendChild(opForm);
  opCard.appendChild(el('div', null, 'divider'));

  const opWrap = el('div', null, 'table-wrap');
  const opTable = document.createElement('table');
  const opHead = document.createElement('thead');
  const opHr = document.createElement('tr');
  ['Username', 'Role', '2FA', 'Status', 'Action'].forEach((h) => opHr.appendChild(el('th', h)));
  opHead.appendChild(opHr);
  opTable.appendChild(opHead);
  const opBody = document.createElement('tbody');
  operators.forEach((op) => {
    const tr = document.createElement('tr');
    const nameTd = document.createElement('td');
    nameTd.appendChild(el('div', op.username, 'check-title'));
    if (op.email) nameTd.appendChild(el('div', op.email, 'check-detail'));
    tr.appendChild(nameTd);
    tr.appendChild(el('td', op.role, 'mono'));
    tr.appendChild(el('td', op.totp_enabled ? 'enabled' : 'pending', op.totp_enabled ? 'status-ok' : 'status-warn'));
    tr.appendChild(el('td', op.is_active ? 'active' : 'disabled', op.is_active ? 'status-ok' : 'status-bad'));
    const act = document.createElement('td');
    const isSelf = currentAdmin && currentAdmin.id === op.id;
    act.appendChild(
      makeBtn(
        op.is_active ? 'Disable' : 'Enable',
        op.is_active ? 'btn-danger btn-sm' : 'btn-secondary btn-sm',
        async () => {
          try {
            await api('/operators/' + op.id, {
              method: 'PATCH',
              body: JSON.stringify({ is_active: !op.is_active }),
            });
            toast('Operator status updated.');
            await loadTab('security');
          } catch (err) {
            toast(err.message, true);
          }
        },
        !isSuperAdmin || isSelf
      )
    );
    tr.appendChild(act);
    opBody.appendChild(tr);
  });
  opTable.appendChild(opBody);
  opWrap.appendChild(opTable);
  opCard.appendChild(opWrap);
  topGrid.appendChild(opCard);

  // Security Policy Card
  const polCard = el('section', null, 'card stack-md');
  polCard.appendChild(el('h2', 'Security Policy', 'card-title'));
  polCard.appendChild(el('p', 'Stored in database settings and audited on every modification.', 'card-subtitle'));

  const polForm = document.createElement('form');
  polForm.className = 'stack-md';
  const twoFaNote = el('div', 'Mandatory TOTP 2FA: Always Enforced (cannot be disabled via web console)', 'check-detail');
  const cbInt = makeCheckbox('Require Play Integrity attestation on mobile auth', policy.play_integrity_enforce, !isSuperAdmin);
  const cbDisp = makeCheckbox('Block disposable email domains', policy.block_disposable_emails, !isSuperAdmin);
  polForm.appendChild(twoFaNote);
  polForm.appendChild(cbInt.wrapper);
  polForm.appendChild(cbDisp.wrapper);

  const pg = el('div', null, 'form-grid-3');
  const maxDev = makeInput('number', policy.max_devices_per_account);
  maxDev.disabled = !isSuperAdmin;
  const ttlMin = makeInput('number', policy.admin_session_ttl_minutes);
  ttlMin.disabled = !isSuperAdmin;
  const rl5m = makeInput('number', policy.rate_limit_login_per_5m);
  rl5m.disabled = !isSuperAdmin;
  pg.appendChild(makeField('Max Devices', maxDev));
  pg.appendChild(makeField('Session TTL (min)', ttlMin));
  pg.appendChild(makeField('Login Limit / 5m', rl5m));
  polForm.appendChild(pg);

  const cidrInp = makeInput('text', policy.allowed_admin_cidrs || '', 'e.g. 203.0.113.0/24 (optional)');
  cidrInp.disabled = !isSuperAdmin;
  polForm.appendChild(makeField('Allowed Admin CIDRs', cidrInp));

  const savePolBtn = el('button', 'Save Security Policy', 'btn btn-primary');
  savePolBtn.type = 'submit';
  savePolBtn.disabled = !isSuperAdmin;
  polForm.appendChild(el('div', null, 'row-gap')).appendChild(savePolBtn);

  polForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/settings/security', {
        method: 'PUT',
        body: JSON.stringify({
          play_integrity_enforce: cbInt.input.checked,
          block_disposable_emails: cbDisp.input.checked,
          max_devices_per_account: Number(maxDev.value),
          admin_session_ttl_minutes: Number(ttlMin.value),
          rate_limit_login_per_5m: Number(rl5m.value),
          allowed_admin_cidrs: cidrInp.value.trim(),
        }),
      });
      toast('Security policy saved.');
      await loadTab('security');
    } catch (err) {
      toast(err.message, true);
    }
  });
  polCard.appendChild(polForm);
  topGrid.appendChild(polCard);

  box.appendChild(topGrid);

  // Audit Log Table
  const logCard = el('section', null, 'card stack-md');
  const logHeader = el('div', null, 'row-between');
  logHeader.appendChild(el('h2', 'Audit Log', 'card-title'));
  const logSearchRow = el('div', null, 'row-gap');
  const logSearchInp = makeInput('search', state.auditSearch, 'Filter action (e.g. plan_updated)');
  logSearchInp.style.width = '240px';
  const logFilterBtn = makeBtn('Filter', 'btn-secondary', () => {
    state.auditSearch = logSearchInp.value.trim();
    loadTab('security');
  });
  logSearchInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      state.auditSearch = logSearchInp.value.trim();
      loadTab('security');
    }
  });
  logSearchRow.appendChild(logSearchInp);
  logSearchRow.appendChild(logFilterBtn);
  logHeader.appendChild(logSearchRow);
  logCard.appendChild(logHeader);

  if (!logs.length) {
    logCard.appendChild(el('p', 'No matching audit events.', 'muted'));
  } else {
    const wrap = el('div', null, 'table-wrap');
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['Time (UTC)', 'Actor', 'Action', 'Target', 'Details'].forEach((h) => hr.appendChild(el('th', h)));
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    logs.forEach((l) => {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', formatDateTime(l.created_at), 'mono'));
      tr.appendChild(el('td', l.actor_type));
      tr.appendChild(el('td', l.action, 'mono'));
      tr.appendChild(el('td', l.target_type || '-'));
      tr.appendChild(el('td', l.metadata ? JSON.stringify(l.metadata) : '-', 'mono'));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    logCard.appendChild(wrap);
  }
  box.appendChild(logCard);
}

/* ==================== CORE NAVIGATION & AUTH ==================== */
async function loadTab(tab) {
  currentTab = tab;
  syncNavState(tab);
  setMobileDrawer(false);
  const box = document.getElementById('tabContent');
  box.textContent = '';
  const loadingCard = el('div', null, 'card');
  loadingCard.appendChild(el('p', 'Loading ' + (TAB_TITLES[tab] || tab) + '...', 'muted'));
  box.appendChild(loadingCard);

  try {
    if (tab === 'overview') {
      await renderOverview(box);
    } else if (tab === 'users') {
      await renderUsers(box);
    } else if (tab === 'orders') {
      await renderOrders(box);
    } else if (tab === 'plans') {
      await renderPlans(box);
    } else if (tab === 'servers') {
      await renderServers(box);
    } else if (tab === 'growth') {
      await renderGrowth(box);
    } else if (tab === 'rules') {
      await renderRules(box);
    } else if (tab === 'security') {
      await renderSecurity(box);
    }
  } catch (err) {
    box.textContent = '';
    const errCard = el('div', null, 'card');
    errCard.appendChild(el('div', 'Failed to load view: ' + err.message, 'error-banner'));
    box.appendChild(errCard);
  }
}

function showLoginError(msg) {
  const errEl = document.getElementById('loginErr');
  if (!msg) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  } else {
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
  }
}

async function enterConsole(token, adminInfo) {
  accessToken = token;
  currentAdmin = adminInfo || null;
  if (!currentAdmin) {
    try {
      currentAdmin = await api('/me');
    } catch (_) {
      currentAdmin = { username: 'Admin', role: 'super_admin' };
    }
  }
  document.getElementById('operatorName').textContent = currentAdmin.username || 'Admin';
  document.getElementById('operatorRole').textContent = currentAdmin.role || 'super_admin';
  document.getElementById('totpSetupBox').classList.add('hidden');
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('appView').classList.remove('hidden');
  showLoginError('');
  await loadTab('overview');
}

function handleLogout() {
  accessToken = null;
  currentAdmin = null;
  document.getElementById('totp').value = '';
  document.getElementById('totpSetupBox').classList.add('hidden');
  showLoginError('');
  setMobileDrawer(false);
  closeModal();
  document.getElementById('appView').classList.add('hidden');
  document.getElementById('loginView').classList.remove('hidden');
}

function initAdminApp() {
  // Restore UI theme preference (non-sensitive)
  try {
    const savedTheme = localStorage.getItem('persiaping_admin_theme');
    applyTheme(savedTheme === 'dark');
  } catch (_) {
    applyTheme(false);
  }

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showLoginError('');
    try {
      const username = document.getElementById('u').value.trim();
      const password = document.getElementById('p').value;
      const rawCode = document.getElementById('totp').value.trim();
      const isSixDigit = /^\d{6}$/.test(rawCode);
      const payload = {
        username,
        password,
        totp_code: isSixDigit ? rawCode : null,
        backup_code: rawCode && !isSixDigit ? rawCode : null,
      };
      const res = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.totp_setup_required) {
        document.getElementById('totpUri').textContent = res.totp_uri;
        document.getElementById('totpSetupBox').classList.remove('hidden');
        return;
      }
      await enterConsole(res.access_token, res.admin);
    } catch (err) {
      showLoginError(err.message);
    }
  });

  document.getElementById('copyTotpUriBtn').addEventListener('click', async () => {
    const uri = document.getElementById('totpUri').textContent || '';
    if (!uri) return;
    try {
      await navigator.clipboard.writeText(uri);
      toast('Copied otpauth URI to clipboard.');
    } catch (_) {
      toast('Select and copy the URI manually.', true);
    }
  });

  document.getElementById('confirmTotpBtn').addEventListener('click', async () => {
    showLoginError('');
    try {
      const username = document.getElementById('u').value.trim();
      const password = document.getElementById('p').value;
      const totp_code = document.getElementById('totp').value.trim();
      const res = await api('/auth/totp/confirm', {
        method: 'POST',
        body: JSON.stringify({ username, password, totp_code }),
      });
      await enterConsole(res.access_token, res.admin);
      if (Array.isArray(res.backup_codes) && res.backup_codes.length) {
        openModal('Save Your One-Time Recovery Backup Codes', (body) => {
          body.appendChild(
            el(
              'p',
              'Store these single-use recovery codes in a password manager. They are shown only once and can be entered in the 2FA field if you lose your authenticator.',
              'muted'
            )
          );
          const pre = el('pre', res.backup_codes.join('\n'), 'code-preview mono');
          body.appendChild(pre);
        });
      }
      toast('2FA enrolled and enabled.');
    } catch (err) {
      showLoginError(err.message);
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', handleLogout);

  document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      loadTab(btn.dataset.tab);
    });
  });

  document.getElementById('refreshBtn').addEventListener('click', () => {
    loadTab(currentTab);
  });

  document.getElementById('themeToggleBtn').addEventListener('click', () => {
    const isDark = document.documentElement.classList.contains('dark');
    applyTheme(!isDark);
  });

  document.getElementById('openSidebarBtn').addEventListener('click', () => setMobileDrawer(true));
  document.getElementById('closeSidebarBtn').addEventListener('click', () => setMobileDrawer(false));
  document.getElementById('sidebarBackdrop').addEventListener('click', () => setMobileDrawer(false));

  document.getElementById('closeModalBtn').addEventListener('click', closeModal);
  document.getElementById('modalOverlay').addEventListener('click', (e) => {
    if (e.target === document.getElementById('modalOverlay')) {
      closeModal();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminApp);
} else {
  initAdminApp();
}
