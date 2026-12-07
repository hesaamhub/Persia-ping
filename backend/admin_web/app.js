'use strict';

// Token is kept strictly in JS memory — never stored in localStorage/sessionStorage
let accessToken = null;
let currentTab = 'users';

async function api(path, opts = {}) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
  if (accessToken) {
    headers['Authorization'] = 'Bearer ' + accessToken;
  }
  const res = await fetch('/admin/api' + path, Object.assign({}, opts, { headers }));
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || ('HTTP ' + res.status));
  }
  return data;
}

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}

function showTabError(box, err) {
  const existing = box.querySelector('.tab-err');
  if (existing) existing.remove();
  const msg = el('div', 'Error: ' + err.message, 'err tab-err');
  box.prepend(msg);
}

function setActiveTabButton(tab) {
  document.querySelectorAll('.tabs button').forEach((b) => {
    if (b.dataset.tab === tab) {
      b.classList.add('primary');
    } else {
      b.classList.remove('primary');
    }
  });
}

async function loadTab(tab) {
  currentTab = tab;
  setActiveTabButton(tab);
  const box = document.getElementById('tabContent');
  box.textContent = 'Loading...';
  try {
    if (tab === 'users') {
      const users = await api('/users');
      box.textContent = '';
      if (!users.length) {
        box.appendChild(el('p', 'No users registered yet.', 'muted'));
        return;
      }
      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['Email', 'Status', 'Plan', 'Expires', 'Risk', 'Actions'].forEach((h) => hr.appendChild(el('th', h)));
      thead.appendChild(hr);
      table.appendChild(thead);
      const tbody = document.createElement('tbody');
      users.forEach((u) => {
        const tr = document.createElement('tr');
        tr.appendChild(el('td', u.email));
        tr.appendChild(el('td', u.status));
        tr.appendChild(el('td', u.subscription ? u.subscription.kind : 'none'));
        tr.appendChild(el('td', u.subscription ? u.subscription.expires_at.slice(0, 10) : '-'));
        tr.appendChild(el('td', u.risk_score));
        const act = document.createElement('td');
        const extBtn = el('button', '+30d');
        extBtn.type = 'button';
        extBtn.addEventListener('click', async () => {
          try {
            await api('/users/' + u.id + '/extend', {
              method: 'POST',
              body: JSON.stringify({ days: 30, include_gaming: true }),
            });
            await loadTab('users');
          } catch (err) {
            showTabError(box, err);
          }
        });
        const blkBtn = el('button', u.status === 'blocked' ? 'Unblock' : 'Block', 'danger');
        blkBtn.type = 'button';
        blkBtn.style.marginLeft = '6px';
        blkBtn.addEventListener('click', async () => {
          try {
            await api('/users/' + u.id + '/block', {
              method: 'POST',
              body: JSON.stringify({ blocked: u.status !== 'blocked' }),
            });
            await loadTab('users');
          } catch (err) {
            showTabError(box, err);
          }
        });
        act.appendChild(extBtn);
        act.appendChild(blkBtn);
        tr.appendChild(act);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      box.appendChild(table);
    } else if (tab === 'orders') {
      const orders = await api('/orders');
      box.textContent = '';
      if (!orders.length) {
        box.appendChild(el('p', 'No orders yet.', 'muted'));
        return;
      }
      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['Order Code', 'Amount (Toman)', 'Status', 'Method', 'Created'].forEach((h) => hr.appendChild(el('th', h)));
      thead.appendChild(hr);
      table.appendChild(thead);
      const tbody = document.createElement('tbody');
      orders.forEach((o) => {
        const tr = document.createElement('tr');
        tr.appendChild(el('td', o.order_code));
        tr.appendChild(el('td', o.amount_toman.toLocaleString()));
        tr.appendChild(el('td', o.status));
        tr.appendChild(el('td', o.method || '-'));
        tr.appendChild(el('td', o.created_at.slice(0, 16)));
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      box.appendChild(table);
    } else if (tab === 'plans') {
      const [plans, trial, supportCfg] = await Promise.all([
        api('/plans'),
        api('/settings/trial'),
        api('/settings/support'),
      ]);
      box.textContent = '';
      box.appendChild(el('h3', 'Plans (Toman)'));
      plans.forEach((p) => {
        const row = el('div', null, 'row');
        row.style.marginBottom = '10px';
        row.appendChild(el('span', p.name_en + ' (' + p.max_devices + ' user)'));
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.value = String(p.price_toman);
        const save = el('button', 'Save Price', 'primary');
        save.type = 'button';
        save.addEventListener('click', async () => {
          try {
            await api('/plans/' + p.id, {
              method: 'PUT',
              body: JSON.stringify({ price_toman: Number(inp.value) }),
            });
            await loadTab('plans');
          } catch (err) {
            showTabError(box, err);
          }
        });
        row.appendChild(inp);
        row.appendChild(save);
        box.appendChild(row);
      });

      box.appendChild(el('h3', 'Trial Settings (Groups 1 & 6 only)'));
      const trRow = el('div', null, 'row');
      const dInp = document.createElement('input');
      dInp.type = 'number';
      dInp.value = String(trial.trial_days);
      const gInp = document.createElement('input');
      gInp.type = 'number';
      gInp.value = String(trial.trial_data_gb);
      const saveTrial = el('button', 'Save Trial', 'primary');
      saveTrial.type = 'button';
      saveTrial.addEventListener('click', async () => {
        try {
          await api('/settings/trial', {
            method: 'PUT',
            body: JSON.stringify({
              trial_enabled: trial.trial_enabled,
              trial_days: Number(dInp.value),
              trial_data_gb: Number(gInp.value),
              show_no_logs_claim: trial.show_no_logs_claim,
            }),
          });
          await loadTab('plans');
        } catch (err) {
          showTabError(box, err);
        }
      });
      trRow.appendChild(el('span', 'Days:'));
      trRow.appendChild(dInp);
      trRow.appendChild(el('span', 'GB:'));
      trRow.appendChild(gInp);
      trRow.appendChild(saveTrial);
      box.appendChild(trRow);

      box.appendChild(el('h3', 'Telegram Support Link'));
      const supRow = el('div', null, 'row');
      const supInp = document.createElement('input');
      supInp.type = 'url';
      supInp.style.minWidth = '300px';
      supInp.value = supportCfg.support_telegram_url || '';
      const saveSup = el('button', 'Save Support Link', 'primary');
      saveSup.type = 'button';
      saveSup.addEventListener('click', async () => {
        try {
          await api('/settings/support', {
            method: 'PUT',
            body: JSON.stringify({ support_telegram_url: supInp.value.trim() }),
          });
          await loadTab('plans');
        } catch (err) {
          showTabError(box, err);
        }
      });
      supRow.appendChild(supInp);
      supRow.appendChild(saveSup);
      box.appendChild(supRow);
    } else if (tab === 'rules') {
      const rules = await api('/category-rules');
      box.textContent = '';
      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['Category', 'Match Type', 'Match Value', 'Priority', 'Active'].forEach((h) => hr.appendChild(el('th', h)));
      thead.appendChild(hr);
      table.appendChild(thead);
      const tbody = document.createElement('tbody');
      rules.forEach((r) => {
        const tr = document.createElement('tr');
        tr.appendChild(el('td', r.category_slug + ' (' + r.name_en + ' / ' + r.name_fa + ')'));
        tr.appendChild(el('td', r.match_type));
        tr.appendChild(el('td', r.match_value));
        tr.appendChild(el('td', r.priority));
        tr.appendChild(el('td', r.is_active ? 'Yes' : 'No'));
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      box.appendChild(table);
    } else if (tab === 'audit') {
      const logs = await api('/audit-logs');
      box.textContent = '';
      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['Time', 'Actor', 'Action', 'Target'].forEach((h) => hr.appendChild(el('th', h)));
      thead.appendChild(hr);
      table.appendChild(thead);
      const tbody = document.createElement('tbody');
      logs.forEach((l) => {
        const tr = document.createElement('tr');
        tr.appendChild(el('td', l.created_at.slice(0, 19)));
        tr.appendChild(el('td', l.actor_type));
        tr.appendChild(el('td', l.action));
        tr.appendChild(el('td', l.target_type || '-'));
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      box.appendChild(table);
    }
  } catch (err) {
    box.textContent = 'Error: ' + err.message;
  }
}

function initAdminApp() {
  const loginForm = document.getElementById('loginForm');
  const confirmTotpBtn = document.getElementById('confirmTotpBtn');
  const logoutBtn = document.getElementById('logoutBtn');

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    document.getElementById('loginErr').textContent = '';
    try {
      const username = document.getElementById('u').value.trim();
      const password = document.getElementById('p').value;
      const totp_code = document.getElementById('totp').value.trim() || null;
      const res = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password, totp_code }),
      });
      if (res.totp_setup_required) {
        document.getElementById('totpUri').textContent = res.totp_uri;
        document.getElementById('totpSetupBox').classList.remove('hidden');
        return;
      }
      accessToken = res.access_token;
      document.getElementById('totpSetupBox').classList.add('hidden');
      document.getElementById('loginView').classList.add('hidden');
      document.getElementById('appView').classList.remove('hidden');
      await loadTab('users');
    } catch (err) {
      document.getElementById('loginErr').textContent = err.message;
    }
  });

  confirmTotpBtn.addEventListener('click', async () => {
    document.getElementById('loginErr').textContent = '';
    try {
      const username = document.getElementById('u').value.trim();
      const password = document.getElementById('p').value;
      const totp_code = document.getElementById('totp').value.trim();
      const res = await api('/auth/totp/confirm', {
        method: 'POST',
        body: JSON.stringify({ username, password, totp_code }),
      });
      accessToken = res.access_token;
      document.getElementById('totpSetupBox').classList.add('hidden');
      document.getElementById('loginView').classList.add('hidden');
      document.getElementById('appView').classList.remove('hidden');
      await loadTab('users');
    } catch (err) {
      document.getElementById('loginErr').textContent = err.message;
    }
  });

  logoutBtn.addEventListener('click', () => {
    accessToken = null;
    document.getElementById('totp').value = '';
    document.getElementById('totpSetupBox').classList.add('hidden');
    document.getElementById('loginErr').textContent = '';
    document.getElementById('appView').classList.add('hidden');
    document.getElementById('loginView').classList.remove('hidden');
  });

  document.querySelectorAll('.tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      loadTab(btn.dataset.tab);
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminApp);
} else {
  initAdminApp();
}
