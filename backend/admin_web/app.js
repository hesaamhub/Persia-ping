/* Persia Ping Admin Console — strict CSP, zero inline scripts/handlers, memory-only JWT */
'use strict';

(function () {
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var ICON_PATHS = {
    grid: [
      { tag: 'rect', attrs: { x: '3', y: '3', width: '7', height: '7', rx: '1.5' } },
      { tag: 'rect', attrs: { x: '14', y: '3', width: '7', height: '7', rx: '1.5' } },
      { tag: 'rect', attrs: { x: '14', y: '14', width: '7', height: '7', rx: '1.5' } },
      { tag: 'rect', attrs: { x: '3', y: '14', width: '7', height: '7', rx: '1.5' } }
    ],
    users: [
      { tag: 'path', attrs: { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' } },
      { tag: 'circle', attrs: { cx: '9', cy: '7', r: '4' } },
      { tag: 'path', attrs: { d: 'M22 21v-2a4 4 0 0 0-3-3.87' } },
      { tag: 'path', attrs: { d: 'M16 3.13a4 4 0 0 1 0 7.75' } }
    ],
    'credit-card': [
      { tag: 'rect', attrs: { x: '2', y: '5', width: '20', height: '14', rx: '2' } },
      { tag: 'line', attrs: { x1: '2', y1: '10', x2: '22', y2: '10' } }
    ],
    sliders: [
      { tag: 'line', attrs: { x1: '4', y1: '21', x2: '4', y2: '14' } },
      { tag: 'line', attrs: { x1: '4', y1: '10', x2: '4', y2: '3' } },
      { tag: 'line', attrs: { x1: '12', y1: '21', x2: '12', y2: '12' } },
      { tag: 'line', attrs: { x1: '12', y1: '8', x2: '12', y2: '3' } },
      { tag: 'line', attrs: { x1: '20', y1: '21', x2: '20', y2: '16' } },
      { tag: 'line', attrs: { x1: '20', y1: '12', x2: '20', y2: '3' } },
      { tag: 'line', attrs: { x1: '2', y1: '14', x2: '6', y2: '14' } },
      { tag: 'line', attrs: { x1: '10', y1: '8', x2: '14', y2: '8' } },
      { tag: 'line', attrs: { x1: '18', y1: '16', x2: '22', y2: '16' } }
    ],
    globe: [
      { tag: 'circle', attrs: { cx: '12', cy: '12', r: '10' } },
      { tag: 'line', attrs: { x1: '2', y1: '12', x2: '22', y2: '12' } },
      { tag: 'path', attrs: { d: 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z' } }
    ],
    megaphone: [
      { tag: 'path', attrs: { d: 'm3 11 18-5v12L3 14v-3z' } },
      { tag: 'path', attrs: { d: 'M11.6 16.8a3 3 0 1 1-5.8-1.6' } }
    ],
    layers: [
      { tag: 'polygon', attrs: { points: '12 2 2 7 12 12 22 7 12 2' } },
      { tag: 'polyline', attrs: { points: '2 17 12 22 22 17' } },
      { tag: 'polyline', attrs: { points: '2 12 12 17 22 12' } }
    ],
    shield: [
      { tag: 'path', attrs: { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' } }
    ],
    lock: [
      { tag: 'rect', attrs: { x: '3', y: '11', width: '18', height: '11', rx: '2', ry: '2' } },
      { tag: 'path', attrs: { d: 'M7 11V7a5 5 0 0 1 10 0v4' } }
    ],
    moon: [
      { tag: 'path', attrs: { d: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z' } }
    ],
    sun: [
      { tag: 'circle', attrs: { cx: '12', cy: '12', r: '4' } },
      { tag: 'path', attrs: { d: 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41' } }
    ],
    refresh: [
      { tag: 'polyline', attrs: { points: '23 4 23 10 17 10' } },
      { tag: 'path', attrs: { d: 'M20.49 15a9 9 0 1 1-2.12-9.36L23 10' } }
    ],
    logout: [
      { tag: 'path', attrs: { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' } },
      { tag: 'polyline', attrs: { points: '16 17 21 12 16 7' } },
      { tag: 'line', attrs: { x1: '21', y1: '12', x2: '9', y2: '12' } }
    ],
    check: [
      { tag: 'polyline', attrs: { points: '20 6 9 17 4 12' } }
    ],
    alert: [
      { tag: 'circle', attrs: { cx: '12', cy: '12', r: '10' } },
      { tag: 'line', attrs: { x1: '12', y1: '8', x2: '12', y2: '12' } },
      { tag: 'line', attrs: { x1: '12', y1: '16', x2: '12.01', y2: '16' } }
    ],
    activity: [
      { tag: 'polyline', attrs: { points: '22 12 18 12 15 21 9 3 6 12 2 12' } }
    ],
    send: [
      { tag: 'line', attrs: { x1: '22', y1: '2', x2: '11', y2: '13' } },
      { tag: 'polygon', attrs: { points: '22 2 15 22 11 13 2 9 22 2' } }
    ],
    server: [
      { tag: 'rect', attrs: { x: '2', y: '2', width: '20', height: '8', rx: '2' } },
      { tag: 'rect', attrs: { x: '2', y: '14', width: '20', height: '8', rx: '2' } },
      { tag: 'line', attrs: { x1: '6', y1: '6', x2: '6.01', y2: '6' } },
      { tag: 'line', attrs: { x1: '6', y1: '18', x2: '6.01', y2: '18' } }
    ],
    user: [
      { tag: 'path', attrs: { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' } },
      { tag: 'circle', attrs: { cx: '12', cy: '7', r: '4' } }
    ],
    trash: [
      { tag: 'polyline', attrs: { points: '3 6 5 6 21 6' } },
      { tag: 'path', attrs: { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' } }
    ]
  };

  var TAB_TITLES = {
    overview: 'Overview',
    users: 'Users & Devices',
    orders: 'Orders & Billing',
    plans: 'Plans, Trial & Support',
    servers: 'Upstream Catalog',
    growth: 'Promos & Broadcast',
    rules: 'Category Rules',
    security: 'RBAC & Security'
  };

  /* -------------------- Pure Formatters & Helpers -------------------- */

  function formatApiError(data, statusCode, fallbackMessage) {
    if (data && typeof data === 'object') {
      var detail = data.detail !== undefined ? data.detail : data.message;
      if (typeof detail === 'string' && detail.trim()) {
        return detail.trim();
      }
      if (Array.isArray(detail) && detail.length > 0) {
        var parts = detail.map(function (item) {
          if (typeof item === 'string') return item;
          if (item && typeof item === 'object') {
            var loc = Array.isArray(item.loc)
              ? item.loc.filter(function (part) { return part !== 'body'; }).join('.')
              : '';
            var msg = typeof item.msg === 'string' ? item.msg : JSON.stringify(item);
            return loc ? loc + ': ' + msg : msg;
          }
          return String(item);
        }).filter(Boolean);
        if (parts.length > 0) {
          return parts.join('; ');
        }
      }
      if (detail && typeof detail === 'object') {
        if (typeof detail.message === 'string' && detail.message.trim()) {
          return detail.message.trim();
        }
        try {
          return JSON.stringify(detail);
        } catch (_e) {
          /* fall through */
        }
      }
    }
    if (typeof data === 'string' && data.trim()) {
      return data.trim();
    }
    if (fallbackMessage && typeof fallbackMessage === 'string' && fallbackMessage !== '[object Object]') {
      return fallbackMessage;
    }
    return statusCode ? 'Request failed (HTTP ' + statusCode + ')' : 'Unexpected request error';
  }

  function formatToman(amount) {
    var num = Number(amount);
    if (!Number.isFinite(num)) return '0 T';
    return Math.round(num).toLocaleString('en-US') + ' T';
  }

  function formatRoleLabel(role) {
    var map = {
      super_admin: 'Super Admin',
      operations: 'Operations',
      finance: 'Finance',
      support: 'Support'
    };
    return map[role] || String(role || 'Operator');
  }

  function formatDateTime(iso) {
    if (!iso) return 'Never';
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  }

  function buildCsvCell(value) {
    var s = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function containsIranFlag(text) {
    if (!text) return false;
    return String(text).indexOf('\uD83C\uDDEE\uD83C\uDDF7') !== -1;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      formatApiError: formatApiError,
      formatToman: formatToman,
      formatRoleLabel: formatRoleLabel,
      formatDateTime: formatDateTime,
      buildCsvCell: buildCsvCell,
      containsIranFlag: containsIranFlag,
      hasRole: hasRole,
      roleAllows: roleAllows,
      buildLoginPayload: buildLoginPayload,
      resolveLoginOutcome: resolveLoginOutcome,
      panelSyncSummary: panelSyncSummary,
      renderLiveStrip: renderLiveStrip
    };
    if (typeof document === 'undefined') {
      return;
    }
  }

  /* -------------------- DOM & SVG Builders (Safe, No innerHTML) -------------------- */

  function createIconSvg(name) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    var shapes = ICON_PATHS[name] || ICON_PATHS.shield;
    shapes.forEach(function (shape) {
      var node = document.createElementNS(SVG_NS, shape.tag);
      Object.keys(shape.attrs).forEach(function (k) {
        node.setAttribute(k, shape.attrs[k]);
      });
      svg.appendChild(node);
    });
    return svg;
  }

  function hydrateStaticIcons(root) {
    var nodes = (root || document).querySelectorAll('[data-icon]');
    nodes.forEach(function (holder) {
      var iconName = holder.getAttribute('data-icon');
      clearNode(holder);
      holder.appendChild(createIconSvg(iconName));
    });
  }

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function el(tag, props, children) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        var val = props[key];
        if (val === undefined || val === null || val === false) return;
        if (key === 'className') {
          node.className = val;
        } else if (key === 'text') {
          node.textContent = String(val);
        } else if (key === 'dataset') {
          Object.keys(val).forEach(function (dk) {
            node.dataset[dk] = String(val[dk]);
          });
        } else if (key.indexOf('on') === 0 && typeof val === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), val);
        } else if (key === 'checked' || key === 'disabled' || key === 'required' || key === 'selected') {
          node[key] = Boolean(val);
        } else if (key === 'value') {
          node.value = String(val);
        } else {
          node.setAttribute(key, String(val));
        }
      });
    }
    if (children !== undefined && children !== null) {
      var list = Array.isArray(children) ? children : [children];
      list.forEach(function (child) {
        if (child === undefined || child === null || child === false) return;
        if (typeof child === 'string' || typeof child === 'number') {
          node.appendChild(document.createTextNode(String(child)));
        } else {
          node.appendChild(child);
        }
      });
    }
    return node;
  }

  function emptyStateBox(text) {
    return el('div', { className: 'empty-state', text: text || 'No data yet' });
  }

  function badgeEl(text, variant) {
    return el('span', { className: 'badge badge-' + (variant || 'neutral'), text: text });
  }

  function iconWell(iconName, colorClass) {
    return el('div', { className: 'icon-well ' + (colorClass || 'well-blue') }, createIconSvg(iconName));
  }

  /* -------------------- Application State (JWT strictly in memory) -------------------- */

  var state = {
    token: null,
    admin: null,
    activeTab: 'overview',
    overviewCache: null,
    usersFilter: 'all',
    usersQuery: '',
    usersShowAdd: false,
    ordersStatus: '',
    ordersQuery: '',
    ordersShowManual: false,
    plansShowAdd: false,
    catalogCategory: 'all',
    promosShowAdd: false,
    normalizerAudience: 'paid',
    normalizerSamples: [
      { tag: '🇩🇪 Germany Frankfurt #1 [Vless]', group_id: 1, type: 'vless' },
      { tag: '🇳🇱 Netherlands Direct Gaming', group_id: 7, type: 'vless' },
      { tag: '🇮🇷 Iran Gateway #1', group_id: 6, type: 'vless' },
      { tag: '🇩🇪🇳🇱 Compound Disruption Node', group_id: 1, type: 'vless' }
    ],
    normalizerResult: null,
    auditQuery: '',
    theme: 'light'
  };

  // Pure RBAC predicate: super_admin implies everything else, an empty role implies nothing.
  function roleAllows(role) {
    var current = String(role === undefined || role === null ? '' : role);
    if (current === 'super_admin') return true;
    for (var i = 1; i < arguments.length; i++) {
      if (current === arguments[i]) return true;
    }
    return false;
  }

  function hasRole() {
    var args = Array.prototype.slice.call(arguments);
    var current = state && state.admin && state.admin.role ? state.admin.role : '';
    return roleAllows.apply(null, [current].concat(args));
  }

  /* -------------------- Login / Panel-Queue Pure Helpers (unit-testable) -------------------- */

  function buildLoginPayload(username, password, rawCode) {
    var u = String(username === undefined || username === null ? '' : username).trim();
    var p = String(password === undefined || password === null ? '' : password);
    var code = String(rawCode === undefined || rawCode === null ? '' : rawCode).trim();
    if (!u || !p) return null;
    var payload = { username: u, password: p };
    if (code) {
      // Six digits are a TOTP step; anything else is treated as a hashed backup code.
      if (/^\d{6}$/.test(code)) payload.totp_code = code;
      else payload.backup_code = code;
    }
    return payload;
  }

  function resolveLoginOutcome(res) {
    if (!res || typeof res !== 'object') return { step: 'error', message: 'Unexpected login response' };
    if (res.totp_setup_required) return { step: 'totp_setup' };
    if (res.access_token) return { step: 'authenticated', token: res.access_token, admin: res.admin || null };
    return { step: 'error', message: 'Unexpected login response' };
  }

  // Maps the backend's panel-sync outbox counters onto operator-visible urgency.
  function panelSyncSummary(metrics) {
    var m = metrics || {};
    var pending = Number(m.panel_sync_pending_jobs || 0);
    var failed = Number(m.panel_sync_failed_jobs || 0);
    var level = 'ok';
    var text = 'Panel queue clear';
    if (failed > 0) {
      level = 'err';
      text = failed + ' panel sync job' + (failed === 1 ? '' : 's') + ' failed — needs recovery';
    } else if (pending > 0) {
      level = 'warn';
      text = pending + ' panel change' + (pending === 1 ? '' : 's') + ' queued for retry';
    }
    return {
      pending: pending,
      failed: failed,
      level: level,
      text: text,
      hidden: pending <= 0 && failed <= 0
    };
  }

  /* -------------------- Toast & Error Handling -------------------- */

  function showToast(message, type) {
    var stack = document.getElementById('toastStack');
    if (!stack) return;
    var safeMsg = typeof message === 'string' && message !== '[object Object]' ? message : 'Operation updated';
    var toast = el('div', { className: 'toast ' + (type === 'err' ? 'err' : 'ok') }, [
      el('span', { className: 'btn-icon' }, createIconSvg(type === 'err' ? 'alert' : 'check')),
      el('span', { text: safeMsg })
    ]);
    stack.appendChild(toast);
    window.setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 4200);
  }

  function showLoginError(msg) {
    var box = document.getElementById('loginErr');
    if (!box) return;
    if (!msg) {
      box.classList.add('hidden');
      box.textContent = '';
      return;
    }
    box.textContent = msg;
    box.classList.remove('hidden');
  }

  /* -------------------- API Client -------------------- */

  async function api(path, options) {
    var opts = options || {};
    var headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (state.token) {
      headers.Authorization = 'Bearer ' + state.token;
    }

    var res;
    try {
      res = await fetch('/admin/api' + path, {
        method: opts.method || 'GET',
        headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
      });
    } catch (_networkErr) {
      throw new Error('Cannot reach backend API. Check your network connection.');
    }

    if (res.status === 204) {
      return null;
    }

    var text = await res.text();
    var parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch (_jsonErr) {
        parsed = text;
      }
    }

    if (res.status === 401 && state.token && path !== '/auth/login' && path !== '/auth/totp/confirm') {
      logout('Your admin session expired. Please sign in again.');
      throw new Error(formatApiError(parsed, 401, 'Session expired'));
    }

    if (!res.ok) {
      throw new Error(formatApiError(parsed, res.status));
    }

    return parsed;
  }

  /* -------------------- Theme -------------------- */

  function applyTheme(nextTheme) {
    state.theme = nextTheme === 'dark' ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', state.theme === 'dark');
    try {
      window.localStorage.setItem('pp_admin_theme', state.theme);
    } catch (_e) {
      /* ignore storage errors */
    }
    var labels = document.querySelectorAll('.theme-label');
    labels.forEach(function (lbl) {
      lbl.textContent = state.theme === 'dark' ? 'Light' : 'Dark';
    });
    ['themeToggleBtn', 'loginThemeToggleBtn'].forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn) return;
      var holder = btn.querySelector('.btn-icon');
      if (holder) {
        clearNode(holder);
        holder.appendChild(createIconSvg(state.theme === 'dark' ? 'sun' : 'moon'));
      }
    });
  }

  function toggleTheme() {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  }

  /* -------------------- Modal -------------------- */

  function openModal(config) {
    var overlay = document.getElementById('modalOverlay');
    var titleEl = document.getElementById('modalTitle');
    var subEl = document.getElementById('modalSubtitle');
    var iconEl = document.getElementById('modalIconWell');
    var bodyEl = document.getElementById('modalBody');
    if (!overlay || !bodyEl) return;

    titleEl.textContent = config.title || 'Details';
    if (config.subtitle) {
      subEl.textContent = config.subtitle;
      subEl.classList.remove('hidden');
    } else {
      subEl.textContent = '';
      subEl.classList.add('hidden');
    }
    iconEl.className = 'icon-well ' + (config.iconColor || 'well-blue');
    clearNode(iconEl);
    iconEl.appendChild(createIconSvg(config.icon || 'user'));

    clearNode(bodyEl);
    if (config.content) {
      bodyEl.appendChild(config.content);
    }
    overlay.classList.remove('hidden');
  }

  function closeModal() {
    var overlay = document.getElementById('modalOverlay');
    if (overlay) overlay.classList.add('hidden');
  }

  /* -------------------- Auth & Session -------------------- */

  function enterConsole(adminInfo) {
    state.admin = adminInfo;
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('appView').classList.remove('hidden');
    document.getElementById('operatorName').textContent = adminInfo.username || 'Operator';
    var roleText = 'Role: ' + formatRoleLabel(adminInfo.role);
    document.getElementById('operatorRole').textContent = roleText;
    document.getElementById('operatorRoleSidebar').textContent = roleText;
    showLoginError('');
    switchTab('overview');
  }

  function logout(reason) {
    state.token = null;
    state.admin = null;
    state.overviewCache = null;
    closeModal();
    document.getElementById('appView').classList.add('hidden');
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('totpSetupBox').classList.add('hidden');
    var pw = document.getElementById('p');
    var totp = document.getElementById('totp');
    if (pw) pw.value = '';
    if (totp) totp.value = '';
    if (reason) showLoginError(reason);
  }

  async function handleLoginSubmit(ev) {
    ev.preventDefault();
    showLoginError('');
    var payload = buildLoginPayload(
      document.getElementById('u').value,
      document.getElementById('p').value,
      document.getElementById('totp').value
    );
    if (!payload) {
      showLoginError('Enter both username and password.');
      return;
    }
    var btn = document.getElementById('loginSubmitBtn');
    btn.disabled = true;
    try {
      var res = await api('/auth/login', { method: 'POST', body: payload });
      var outcome = resolveLoginOutcome(res);
      if (outcome.step === 'totp_setup') {
        renderTotpSetup(res);
        showToast('Scan the QR code with your authenticator, then confirm with a 6-digit code.', 'ok');
        return;
      }
      if (outcome.step === 'authenticated') {
        state.token = outcome.token;
        var me = outcome.admin || (await api('/me'));
        enterConsole(me);
        return;
      }
      showLoginError(outcome.message);
    } catch (err) {
      showLoginError(err.message);
    } finally {
      btn.disabled = false;
    }
  }

  function renderTotpSetup(res) {
    var qrBox = document.getElementById('totpQr');
    // Parse the server-generated QR SVG and rebuild only the tiny safe subset
    // needed by Segno. Never inject markup into the admin page's DOM.
    qrBox.replaceChildren();
    var svgMarkup = res && res.totp_qr_svg;
    if (svgMarkup && typeof DOMParser !== 'undefined') {
      try {
        var parsedSvg = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
        var sourceRoot = parsedSvg.documentElement;
        var svgNamespace = 'http://www.w3.org/2000/svg';
        var allowedTags = { svg: true, path: true };
        var allowedAttributes = {
          xmlns: true, width: true, height: true, viewBox: true,
          version: true, fill: true, d: true, role: true,
          'aria-label': true, 'shape-rendering': true,
        };
        function copySafeSvgNode(source) {
          if (source.nodeType !== 1 || source.namespaceURI !== svgNamespace || !allowedTags[source.localName]) {
            return null;
          }
          var safeNode = document.createElementNS(svgNamespace, source.localName);
          Array.from(source.attributes).forEach(function (attr) {
            if (allowedAttributes[attr.name]) safeNode.setAttribute(attr.name, attr.value);
          });
          Array.from(source.childNodes).forEach(function (child) {
            var safeChild = copySafeSvgNode(child);
            if (safeChild) safeNode.appendChild(safeChild);
          });
          return safeNode;
        }
        if (sourceRoot.localName === 'svg' && sourceRoot.namespaceURI === svgNamespace) {
          var safeSvg = copySafeSvgNode(sourceRoot);
          if (safeSvg) qrBox.appendChild(safeSvg);
        }
      } catch (_) {
        // Invalid QR markup is ignored; the text URI remains available below.
      }
    }
    var secretLine = document.getElementById('totpSecretLine');
    if (res && res.totp_secret) {
      document.getElementById('totpSecret').textContent = res.totp_secret;
      secretLine.classList.remove('hidden');
    } else {
      secretLine.classList.add('hidden');
    }
    document.getElementById('totpUri').textContent = (res && res.totp_uri) || '';
    document.getElementById('totpSetupBox').classList.remove('hidden');
  }

  async function handleConfirmTotp() {
    showLoginError('');
    var u = document.getElementById('u').value.trim();
    var p = document.getElementById('p').value;
    var code = document.getElementById('totp').value.trim();
    if (!/^\d{6}$/.test(code)) {
      showLoginError('Enter the 6-digit code from your authenticator app to confirm enrollment.');
      return;
    }
    try {
      var res = await api('/auth/totp/confirm', {
        method: 'POST',
        body: { username: u, password: p, totp_code: code }
      });
      state.token = res.access_token;
      var me = res.admin || (await api('/me'));
      enterConsole(me);
      if (Array.isArray(res.backup_codes) && res.backup_codes.length > 0) {
        openBackupCodesModal(res.backup_codes);
      }
    } catch (err) {
      showLoginError(err.message);
    }
  }

  function openBackupCodesModal(codes) {
    var content = el('div', { className: 'stack-md' }, [
      el('p', {
        className: 'muted-sm',
        text: 'Save these one-time recovery codes in a password manager now. They will not be shown again.'
      }),
      el(
        'div',
        { className: 'backup-codes-grid' },
        codes.map(function (c) {
          return el('div', { className: 'backup-code-chip', text: c });
        })
      ),
      el('div', { className: 'modal-footer' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-secondary',
          text: 'Copy All Codes',
          onClick: function () {
            if (navigator.clipboard) {
              navigator.clipboard.writeText(codes.join('\n')).then(function () {
                showToast('Backup codes copied to clipboard', 'ok');
              });
            }
          }
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-dark',
          text: 'I Saved These Codes',
          onClick: closeModal
        })
      ])
    ]);
    openModal({
      title: 'One-Time 2FA Backup Codes',
      subtitle: 'Store offline for emergency operator recovery',
      icon: 'shield',
      iconColor: 'well-emerald',
      content: content
    });
  }

  /* -------------------- Live Status Strip (Real Data Only) -------------------- */

  function updateLiveStrip(overview) {
    state.overviewCache = overview;
    if (!overview || !overview.metrics) return;
    var strip = document.getElementById('liveStatusStrip');
    var pendingBadge = document.getElementById('pendingOrdersBadge');
    var m = overview.metrics;

    if (pendingBadge) {
      var pend = Number(m.pending_orders || 0);
      pendingBadge.textContent = String(pend);
      pendingBadge.classList.toggle('hidden', pend <= 0);
    }

    if (strip) renderLiveStrip(overview, strip);
  }

  // Builds the header status strip into `strip`. Split out from updateLiveStrip so the
  // rendering contract can be exercised against a real DOM (lib/admin-web.test.ts).
  function renderLiveStrip(overview, strip) {
    if (!overview || !overview.metrics || !strip) return strip;
    var m = overview.metrics;
    var sync = panelSyncSummary(m);
    clearNode(strip);

    var panelLabel = 'Not probed';
    var panelCls = 'strip-warn';
    if (!m.panel_configured) {
      panelLabel = 'Not configured';
      panelCls = 'strip-err';
    } else if (m.panel_reachable === true) {
      panelLabel = 'Reachable';
      panelCls = 'strip-ok';
    } else if (m.panel_reachable === false) {
      panelLabel = 'Degraded (' + (m.upstream_circuit || 'open') + ')';
      panelCls = 'strip-err';
    }

    if (!sync.hidden) {
      strip.appendChild(el('span', { className: 'strip-' + sync.level, text: sync.text }));
      strip.appendChild(el('span', { text: '\u00b7' }));
    }

    strip.appendChild(el('span', null, [
      'Today: ',
      el('strong', { text: formatToman(m.today_revenue_toman || 0) })
    ]));
    strip.appendChild(el('span', { text: '\u00b7' }));
    strip.appendChild(el('span', null, [
      'Panel API: ',
      el('span', { className: panelCls, text: panelLabel })
    ]));
    strip.appendChild(el('span', { text: '\u00b7' }));
    strip.appendChild(el('span', null, [
      'Catalog: ',
      el('strong', { text: String(m.probed_servers_total || 0) + ' servers' })
    ]));
    return strip;
  }

  /* -------------------- Navigation & Tab Loader -------------------- */

  function switchTab(tabName) {
    if (!TAB_TITLES[tabName]) tabName = 'overview';
    state.activeTab = tabName;
    document.querySelectorAll('#sidebarNav .nav-item').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
    });
    var title = TAB_TITLES[tabName];
    document.getElementById('activeSectionTitle').textContent = title;
    document.getElementById('sectionHeading').textContent = title;
    renderActiveTab();
  }

  async function renderActiveTab() {
    var root = document.getElementById('tabContent');
    clearNode(root);
    root.appendChild(el('div', { className: 'loading-state', text: 'Loading live data...' }));
    try {
      if (state.activeTab === 'overview') await renderOverview(root);
      else if (state.activeTab === 'users') await renderUsers(root);
      else if (state.activeTab === 'orders') await renderOrders(root);
      else if (state.activeTab === 'plans') await renderPlans(root);
      else if (state.activeTab === 'servers') await renderCatalog(root);
      else if (state.activeTab === 'growth') await renderGrowth(root);
      else if (state.activeTab === 'rules') await renderRules(root);
      else if (state.activeTab === 'security') await renderSecurity(root);
    } catch (err) {
      clearNode(root);
      root.appendChild(el('div', { className: 'card stack-md' }, [
        el('div', { className: 'error-banner', text: err.message }),
        el('div', null, [
          el('button', { type: 'button', className: 'btn btn-secondary', text: 'Retry', onClick: renderActiveTab })
        ])
      ]));
    }
  }

  /* -------------------- TAB 1: Overview (Real Telemetry Only) -------------------- */

  async function renderOverview(root) {
    var data = await api('/overview');
    updateLiveStrip(data);
    clearNode(root);

    var m = data.metrics || {};
    var gw = data.gateway || {};
    var pol = data.policy || {};
    var logs = Array.isArray(data.recent_logs) ? data.recent_logs : [];

    var panelStatusText = !m.panel_configured
      ? 'Not Configured'
      : m.panel_reachable === true
      ? 'Reachable'
      : m.panel_reachable === false
      ? 'Unreachable'
      : 'Awaiting Probe';

    var panelWell = !m.panel_configured || m.panel_reachable === false
      ? 'well-danger'
      : m.panel_reachable === true
      ? 'well-emerald'
      : 'well-amber';

    var cats = Array.isArray(m.servers_by_category) ? m.servers_by_category : [];
    var catSummary = cats.length > 0
      ? cats.map(function (c) { return (c.name_en || c.slug) + ': ' + c.count; }).join(' · ')
      : 'No data yet';

    var kpiGrid = el('div', { className: 'kpi-grid' }, [
      el('div', { className: 'kpi-card' }, [
        el('div', { className: 'kpi-top' }, [
          el('span', { className: 'kpi-label', text: "Today's Orders & Revenue" }),
          iconWell('credit-card', 'well-blue')
        ]),
        el('div', { className: 'kpi-value', text: formatToman(m.today_revenue_toman || 0) }),
        el('div', {
          className: 'kpi-sub',
          text: (m.today_paid_orders || 0) + ' paid / ' + (m.today_orders || 0) + ' today · ' + formatToman(m.total_paid_revenue_toman || 0) + ' total'
        })
      ]),
      el('div', { className: 'kpi-card' }, [
        el('div', { className: 'kpi-top' }, [
          el('span', { className: 'kpi-label', text: 'Active Users & Allowances' }),
          iconWell('users', 'well-emerald')
        ]),
        el('div', { className: 'kpi-value', text: String((m.paid_users || 0) + (m.trial_users || 0) + (m.free_allowance_users || 0)) }),
        el('div', {
          className: 'kpi-sub',
          text: (m.paid_users || 0) + ' paid · ' + (m.trial_users || 0) + ' trial · ' + (m.free_allowance_users || 0) + ' free allowance'
        })
      ]),
      el('div', { className: 'kpi-card' }, [
        el('div', { className: 'kpi-top' }, [
          el('span', { className: 'kpi-label', text: 'Upstream Panel API' }),
          iconWell('globe', panelWell)
        ]),
        el('div', { className: 'kpi-value', text: panelStatusText }),
        el('div', {
          className: 'kpi-sub',
          text: 'Circuit: ' + (m.upstream_circuit || 'closed') + ' · Last probe: ' + formatDateTime(m.last_probe_at)
        })
      ]),
      el('div', { className: 'kpi-card' }, [
        el('div', { className: 'kpi-top' }, [
          el('span', { className: 'kpi-label', text: 'Servers by Category' }),
          iconWell('server', 'well-purple')
        ]),
        el('div', { className: 'kpi-value', text: String(m.probed_servers_total || 0) }),
        el('div', { className: 'kpi-sub', text: catSummary })
      ])
    ]);

    var statusRows = [
      {
        ok: Boolean(m.panel_configured && m.panel_reachable !== false),
        warn: Boolean(m.panel_configured && m.panel_reachable === null),
        title: 'Upstream Reseller Panel & Catalog Probe',
        detail: m.panel_configured
          ? 'Circuit ' + (m.upstream_circuit || 'closed') + ' · Last refresh: ' + formatDateTime(m.last_probe_at) + ' · ' + (m.probed_servers_total || 0) + ' server(s)'
          : 'PANEL_BASE_URL is not configured on backend',
        actionLabel: hasRole('operations') ? 'Probe Now' : 'View',
        onAction: async function () {
          if (!hasRole('operations')) {
            switchTab('servers');
            return;
          }
          try {
            var p = await api('/servers/probe', { method: 'POST' });
            showToast('Probe completed: ' + (p.probed_servers || 0) + ' server(s) (' + p.status + ')', 'ok');
            renderActiveTab();
          } catch (err) {
            showToast(err.message, 'err');
          }
        }
      },
      {
        ok: Number(m.failed_panel_revocations || 0) === 0,
        warn: false,
        title: 'Failed Upstream Panel Revocations',
        detail: Number(m.failed_panel_revocations || 0) === 0
          ? 'No pending failed revocations'
          : m.failed_panel_revocations + ' disabled panel slot(s) waiting for revocation retry',
        actionLabel: Number(m.failed_panel_revocations || 0) > 0 && hasRole('operations') ? 'Retry Queue' : 'Catalog',
        onAction: async function () {
          if (Number(m.failed_panel_revocations || 0) > 0 && hasRole('operations')) {
            try {
              var r = await api('/panel/retry-revocations', { method: 'POST' });
              showToast('Retried ' + r.attempted + ' revocation(s): ' + r.succeeded + ' succeeded', 'ok');
              renderActiveTab();
            } catch (err) {
              showToast(err.message, 'err');
            }
          } else {
            switchTab('servers');
          }
        }
      },
      {
        ok: Boolean(pol.trial_gaming_excluded !== false),
        warn: false,
        title: 'Trial & Free Allowance Policy (Gaming Excluded)',
        detail: (pol.trial_days || 3) + ' days @ ' + (pol.trial_daily_mb || 1024) + ' MiB/day, then ' + (pol.post_trial_daily_mb || 100) + ' MiB/day free · Groups [1, 6] only',
        actionLabel: 'Edit',
        onAction: function () { switchTab('plans'); }
      },
      {
        ok: Boolean(gw.configured && gw.webhook_configured),
        warn: Boolean(gw.configured && !gw.webhook_configured),
        title: 'Tetra98 Payment Gateway (' + String(gw.mode || 'live').toUpperCase() + ')',
        detail: (gw.configured ? 'API key configured' : 'API key missing') + ' · ' + (gw.webhook_configured ? 'HMAC webhook secret set' : 'Webhook secret missing'),
        actionLabel: 'Orders',
        onAction: function () { switchTab('orders'); }
      },
      {
        ok: !pol.maintenance_mode,
        warn: Boolean(pol.maintenance_mode),
        title: 'App Maintenance Kill-Switch',
        detail: pol.maintenance_mode ? 'Maintenance mode is currently ON' : 'Maintenance mode is OFF (live client traffic allowed)',
        actionLabel: 'Config',
        onAction: function () { switchTab('growth'); }
      },
      {
        ok: Number(pol.active_operators || 0) > 0 && Number(pol.totp_enrolled || 0) === Number(pol.active_operators || 0),
        warn: false,
        title: 'Operator TOTP 2FA Coverage',
        detail: (pol.totp_enrolled || 0) + ' of ' + (pol.active_operators || 0) + ' active operator(s) enrolled in mandatory 2FA',
        actionLabel: 'Security',
        onAction: function () { switchTab('security'); }
      }
    ];

    var leftCard = el('div', { className: 'card' }, [
      el('div', { className: 'card-head' }, [
        el('div', { className: 'row-gap' }, [
          iconWell('activity', 'well-blue'),
          el('div', null, [
            el('h2', { className: 'card-title', text: 'System Health & Operational Policy' }),
            el('p', { className: 'card-desc', text: 'Live backend indicators — no simulated metrics or node controls' })
          ])
        ])
      ]),
      el(
        'div',
        { className: 'status-list' },
        statusRows.map(function (row) {
          var dotCls = row.ok ? 'ok' : row.warn ? 'warn' : 'err';
          return el('div', { className: 'status-row' }, [
            el('div', { className: 'status-row-left' }, [
              el('span', { className: 'status-dot ' + dotCls }, createIconSvg(row.ok ? 'check' : 'alert')),
              el('div', null, [
                el('div', { className: 'status-title', text: row.title }),
                el('div', { className: 'status-detail', text: row.detail })
              ])
            ]),
            el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: row.actionLabel, onClick: row.onAction })
          ]);
        })
      )
    ]);

    var rightCard = el('div', { className: 'card' }, [
      el('div', { className: 'card-head' }, [
        el('div', { className: 'row-gap' }, [
          iconWell('shield', 'well-emerald'),
          el('h2', { className: 'card-title', text: 'Recent Operations' })
        ]),
        el('button', {
          type: 'button',
          className: 'btn-link',
          text: 'Full log',
          onClick: function () { switchTab('security'); }
        })
      ]),
      logs.length === 0
        ? emptyStateBox('No data yet')
        : el(
            'div',
            null,
            logs.map(function (item) {
              return el('div', { className: 'activity-item' }, [
                el('div', { className: 'activity-action', text: item.action }),
                el('div', { className: 'activity-meta' }, [
                  el('span', { text: (item.actor_type || 'system') + ' → ' + (item.target_type || '-') }),
                  el('span', { text: formatDateTime(item.created_at) })
                ])
              ]);
            })
          )
    ]);

    root.appendChild(kpiGrid);
    root.appendChild(el('div', { className: 'two-col-asymmetric' }, [leftCard, rightCard]));
  }

  /* -------------------- TAB 2: Users & Devices -------------------- */

  async function renderUsers(root) {
    var qs = state.usersQuery ? '?q=' + encodeURIComponent(state.usersQuery) + '&limit=100' : '?limit=100';
    var users = await api('/users' + qs);
    clearNode(root);

    var canManageUsers = hasRole('operations', 'support');

    var filtered = (Array.isArray(users) ? users : []).filter(function (u) {
      if (state.usersFilter === 'blocked') return u.status === 'blocked';
      if (state.usersFilter === 'paid') return u.subscription && u.subscription.kind === 'paid' && u.subscription.status === 'active';
      if (state.usersFilter === 'trial') return u.subscription && u.subscription.kind === 'trial' && u.subscription.status === 'active';
      if (state.usersFilter === 'free') return u.subscription && u.subscription.kind === 'free' && u.subscription.status === 'active';
      return true;
    });

    var searchInput = el('input', {
      type: 'text',
      className: 'search-input',
      placeholder: 'Search by email...',
      value: state.usersQuery
    });
    searchInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        state.usersQuery = searchInput.value.trim();
        renderActiveTab();
      }
    });

    var filterBar = el('div', { className: 'chip-bar' }, [
      ['all', 'All'],
      ['paid', 'Paid'],
      ['trial', 'Trial'],
      ['free', 'Free'],
      ['blocked', 'Blocked']
    ].map(function (pair) {
      return el('button', {
        type: 'button',
        className: 'chip-btn' + (state.usersFilter === pair[0] ? ' active' : ''),
        text: pair[1],
        onClick: function () {
          state.usersFilter = pair[0];
          renderActiveTab();
        }
      });
    }));

    var toolbar = el('div', { className: 'toolbar' }, [
      el('div', { className: 'toolbar-group' }, [
        searchInput,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          text: 'Search',
          onClick: function () {
            state.usersQuery = searchInput.value.trim();
            renderActiveTab();
          }
        }),
        filterBar
      ]),
      el('div', { className: 'toolbar-group' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          text: 'Export CSV',
          onClick: function () { exportUsersCsv(filtered); }
        }),
        canManageUsers
          ? el('button', {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              text: state.usersShowAdd ? 'Close Form' : '+ Add User',
              onClick: function () {
                state.usersShowAdd = !state.usersShowAdd;
                renderActiveTab();
              }
            })
          : null
      ])
    ]);

    var addPanel = null;
    if (state.usersShowAdd && canManageUsers) {
      var emailIn = el('input', { type: 'email', placeholder: 'user@example.com', required: true });
      var daysIn = el('input', { type: 'number', value: '30', min: '0', max: '365' });
      var devIn = el('select', null, [
        el('option', { value: '1', text: '1 Device' }),
        el('option', { value: '2', text: '2 Devices' })
      ]);
      var gamingChk = el('input', { type: 'checkbox', checked: true });

      var addForm = el('form', {
        className: 'inline-form-panel stack-md',
        onSubmit: async function (ev) {
          ev.preventDefault();
          try {
            await api('/users', {
              method: 'POST',
              body: {
                email: emailIn.value.trim(),
                days: Number(daysIn.value || 0),
                max_devices: Number(devIn.value || 1),
                include_gaming: gamingChk.checked
              }
            });
            state.usersShowAdd = false;
            showToast('User provisioned successfully', 'ok');
            renderActiveTab();
          } catch (err) {
            showToast(err.message, 'err');
          }
        }
      }, [
        el('div', { className: 'form-grid' }, [
          el('div', { className: 'field' }, [el('label', { text: 'Email' }), emailIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Paid Days (0 = no sub)' }), daysIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Device Slots' }), devIn]),
          el('button', { type: 'submit', className: 'btn btn-primary', text: 'Provision User' })
        ]),
        el('label', { className: 'checkbox-row' }, [
          gamingChk,
          el('span', { text: 'Include Gaming Group 7 (paid subscriptions only)' })
        ])
      ]);
      addPanel = addForm;
    }

    var tableContent = filtered.length === 0
      ? emptyStateBox('No data yet')
      : el('div', { className: 'table-wrap' }, [
          el('table', { className: 'data-table' }, [
            el('thead', null, el('tr', null, [
              el('th', { text: 'Account' }),
              el('th', { text: 'Subscription' }),
              el('th', { text: 'Devices' }),
              el('th', { text: 'Status' }),
              el('th', { className: 'align-right', text: 'Actions' })
            ])),
            el(
              'tbody',
              null,
              filtered.map(function (u) {
                var sub = u.subscription;
                var subLabel = !sub
                  ? 'None'
                  : sub.kind === 'paid'
                  ? 'Paid (' + (sub.max_devices || 1) + 'u)'
                  : sub.kind === 'free'
                  ? 'Free Allowance (100 MB/d)'
                  : 'Trial (1 GB/d)';
                var subSub = sub && sub.expires_at ? 'Until ' + formatDateTime(sub.expires_at) : 'No active plan';
                var statusVariant = u.status === 'active' ? 'ok' : u.status === 'blocked' ? 'danger' : 'neutral';

                return el('tr', null, [
                  el('td', null, [
                    el('div', { className: 'cell-primary', text: u.email }),
                    el('div', { className: 'cell-sub mono', text: 'Joined ' + formatDateTime(u.created_at) })
                  ]),
                  el('td', null, [
                    el('div', { className: 'cell-primary', text: subLabel }),
                    el('div', { className: 'cell-sub', text: subSub })
                  ]),
                  el('td', { text: String(u.devices_count || 0) + ' / ' + String(sub ? sub.max_devices : 1) }),
                  el('td', null, badgeEl(u.status, statusVariant)),
                  el('td', null, el('div', { className: 'actions-cell' }, [
                    el('button', {
                      type: 'button',
                      className: 'btn-link',
                      text: 'Inspect',
                      onClick: function () { openInspectUserModal(u); }
                    }),
                    canManageUsers
                      ? el('button', {
                          type: 'button',
                          className: 'btn-link',
                          text: '+30d',
                          onClick: async function () {
                            try {
                              await api('/users/' + encodeURIComponent(u.id) + '/extend', {
                                method: 'POST',
                                body: { days: 30, include_gaming: true }
                              });
                              showToast('Extended ' + u.email + ' by +30 days', 'ok');
                              renderActiveTab();
                            } catch (err) {
                              showToast(err.message, 'err');
                            }
                          }
                        })
                      : null,
                    canManageUsers
                      ? el('button', {
                          type: 'button',
                          className: u.status === 'blocked' ? 'btn-link' : 'btn-link btn-link-danger',
                          text: u.status === 'blocked' ? 'Unblock' : 'Block',
                          onClick: async function () {
                            try {
                              await api('/users/' + encodeURIComponent(u.id) + '/block', {
                                method: 'POST',
                                body: { blocked: u.status !== 'blocked', reason: 'Admin console action' }
                              });
                              showToast((u.status === 'blocked' ? 'Unblocked ' : 'Blocked ') + u.email, 'ok');
                              renderActiveTab();
                            } catch (err) {
                              showToast(err.message, 'err');
                            }
                          }
                        })
                      : null
                  ]))
                ]);
              })
            )
          ])
        ]);

    root.appendChild(el('div', { className: 'card' }, [toolbar, addPanel, tableContent]));
  }

  async function openInspectUserModal(user) {
    var canManage = hasRole('operations', 'support');
    var isSuper = hasRole();
    var sub = user.subscription;
    var groups = (sub && Array.isArray(sub.group_ids)) ? sub.group_ids : [1, 6];
    var isPaid = sub && sub.kind === 'paid' && sub.status === 'active';
    var deleteArmed = false;

    var devicesWrap = el('div', { className: 'stack-sm' }, [
      el('div', { className: 'muted-sm', text: 'Loading bound devices...' })
    ]);

    async function loadDevices() {
      try {
        var devs = await api('/users/' + encodeURIComponent(user.id) + '/devices');
        clearNode(devicesWrap);
        if (!Array.isArray(devs) || devs.length === 0) {
          devicesWrap.appendChild(emptyStateBox('No data yet'));
          return;
        }
        devs.forEach(function (d) {
          devicesWrap.appendChild(el('div', { className: 'status-row' }, [
            el('div', null, [
              el('div', { className: 'status-title', text: d.device_label + (d.slot_index !== null && d.slot_index !== undefined ? ' · Slot #' + (d.slot_index + 1) : '') }),
              el('div', { className: 'status-detail', text: d.platform + ' · Last seen ' + formatDateTime(d.last_seen_at) + (d.is_revoked ? ' · Revoked' : '') })
            ]),
            !d.is_revoked && canManage
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-danger-outline btn-sm',
                  text: 'Revoke',
                  onClick: async function () {
                    try {
                      await api('/users/' + encodeURIComponent(user.id) + '/devices/' + encodeURIComponent(d.id), { method: 'DELETE' });
                      showToast('Device revoked', 'ok');
                      loadDevices();
                      renderActiveTab();
                    } catch (err) {
                      showToast(err.message, 'err');
                    }
                  }
                })
              : badgeEl(d.is_revoked ? 'Revoked' : 'Active', d.is_revoked ? 'neutral' : 'ok')
          ]));
        });
      } catch (err) {
        clearNode(devicesWrap);
        devicesWrap.appendChild(el('div', { className: 'error-banner', text: err.message }));
      }
    }

    var extendRow = el('div', { className: 'modal-section' }, [
      el('div', { className: 'modal-section-label', text: 'Subscription Days (Paid Unlimited)' }),
      el('div', { className: 'slot-pill-group' }, [7, 30, 90].map(function (days) {
        return el('button', {
          type: 'button',
          className: 'slot-pill',
          disabled: !canManage,
          text: '+' + days + ' Days',
          onClick: async function () {
            try {
              await api('/users/' + encodeURIComponent(user.id) + '/extend', {
                method: 'POST',
                body: { days: days, include_gaming: true }
              });
              showToast('Extended by +' + days + ' days', 'ok');
              closeModal();
              renderActiveTab();
            } catch (err) {
              showToast(err.message, 'err');
            }
          }
        });
      }))
    ]);

    var currentSlots = sub ? Number(sub.max_devices || 1) : 1;
    var slotsRow = el('div', { className: 'modal-section' }, [
      el('div', { className: 'row-between' }, [
        el('span', { className: 'modal-section-label', text: 'Max Device Slots (Bound: ' + (user.devices_count || 0) + '/' + currentSlots + ')' }),
        canManage
          ? el('button', {
              type: 'button',
              className: 'btn-link btn-link-amber',
              text: 'Revoke All Devices',
              onClick: async function () {
                try {
                  var res = await api('/users/' + encodeURIComponent(user.id) + '/devices/revoke-all', { method: 'POST' });
                  showToast('Revoked ' + (res.revoked_devices || 0) + ' device(s)', 'ok');
                  loadDevices();
                  renderActiveTab();
                } catch (err) {
                  showToast(err.message, 'err');
                }
              }
            })
          : null
      ]),
      el('div', { className: 'slot-pill-group' }, [1, 2, 3, 5].map(function (slots) {
        return el('button', {
          type: 'button',
          className: 'slot-pill' + (currentSlots === slots ? ' active' : ''),
          disabled: !canManage || !sub,
          text: slots + (slots === 1 ? ' Slot' : ' Slots'),
          onClick: async function () {
            try {
              await api('/users/' + encodeURIComponent(user.id) + '/subscription', {
                method: 'PATCH',
                body: { max_devices: slots }
              });
              showToast('Updated device slots to ' + slots, 'ok');
              closeModal();
              renderActiveTab();
            } catch (err) {
              showToast(err.message, 'err');
            }
          }
        });
      }))
    ]);

    var hasGaming = groups.indexOf(7) !== -1;
    var groupsRow = el('div', { className: 'modal-section' }, [
      el('div', { className: 'modal-section-label', text: 'Upstream Server Groups' }),
      el('div', { className: 'slot-pill-group' }, [
        el('span', { className: 'group-chip enabled', text: '✓ Group 1 · Global' }),
        el('span', { className: 'group-chip enabled', text: '✓ Group 6 · Iran Gateway' }),
        el('button', {
          type: 'button',
          className: 'group-chip' + (hasGaming ? ' enabled' : ''),
          disabled: !canManage || !isPaid,
          title: isPaid ? 'Toggle Gaming Group 7 for this paid account' : 'Gaming Group 7 is strictly paid-only',
          text: (hasGaming ? '✓ ' : '+ ') + 'Group 7 · Gaming (Paid)',
          onClick: async function () {
            try {
              await api('/users/' + encodeURIComponent(user.id) + '/subscription', {
                method: 'PATCH',
                body: { include_gaming: !hasGaming }
              });
              showToast((!hasGaming ? 'Enabled' : 'Disabled') + ' Gaming Group 7', 'ok');
              closeModal();
              renderActiveTab();
            } catch (err) {
              showToast(err.message, 'err');
            }
          }
        })
      ])
    ]);

    var syncPanelRow = el('div', { className: 'modal-section' }, [
      el('div', { className: 'row-between' }, [
        el('span', { className: 'modal-section-label', text: 'Guard Panel Provisioning' }),
        el('button', {
          type: 'button',
          className: 'btn-link',
          text: 'Sync Active Subscription',
          disabled: !canManage || !sub,
          onClick: async function () {
            if (!window.confirm('Create or update this user’s active subscription on the configured Guard panel?')) return;
            try {
              var synced = await api('/users/' + encodeURIComponent(user.id) + '/panel/sync', { method: 'POST' });
              showToast('Synced ' + synced.synced_slots + ' slot(s) to Guard', 'ok');
              closeModal();
              renderActiveTab();
            } catch (err) {
              showToast(err.message, 'err');
            }
          }
        })
      ]),
      el('div', { className: 'muted-sm', text: 'Use after switching the upstream panel provider; safe to retry.' })
    ]);

    var deleteBtn = null;
    if (isSuper) {
      deleteBtn = el('button', {
        type: 'button',
        className: 'btn btn-danger-outline',
        onClick: async function () {
          if (!deleteArmed) {
            deleteArmed = true;
            deleteBtn.textContent = 'Click again to confirm Purge PII';
            deleteBtn.className = 'btn btn-danger';
            return;
          }
          try {
            await api('/users/' + encodeURIComponent(user.id), { method: 'DELETE' });
            showToast('User account deleted and PII purged', 'ok');
            closeModal();
            renderActiveTab();
          } catch (err) {
            showToast(err.message, 'err');
          }
        }
      }, [
        el('span', { className: 'btn-icon' }, createIconSvg('trash')),
        el('span', { text: 'Delete Account & Purge PII' })
      ]);
    }

    var body = el('div', { className: 'stack-lg' }, [
      syncPanelRow,
      extendRow,
      slotsRow,
      groupsRow,
      el('div', { className: 'modal-section' }, [
        el('div', { className: 'modal-section-label', text: 'Bound Devices' }),
        devicesWrap
      ]),
      el('div', { className: 'modal-footer' }, [
        deleteBtn || el('span', { className: 'muted-sm', text: 'Account deletion requires Super Admin role' }),
        el('button', { type: 'button', className: 'btn btn-dark', text: 'Done', onClick: closeModal })
      ])
    ]);

    openModal({
      title: user.email,
      subtitle: sub
        ? sub.kind.toUpperCase() + ' · ' + (sub.max_devices || 1) + ' slot(s) · Expires ' + formatDateTime(sub.expires_at)
        : 'No active subscription',
      icon: 'user',
      iconColor: 'well-blue',
      content: body
    });
    loadDevices();
  }

  function exportUsersCsv(rows) {
    if (!rows.length) {
      showToast('No data yet to export', 'err');
      return;
    }
    var lines = [['id', 'email', 'status', 'subscription_kind', 'max_devices', 'devices_count', 'created_at'].join(',')];
    rows.forEach(function (u) {
      lines.push([
        u.id,
        u.email,
        u.status,
        u.subscription ? u.subscription.kind : 'none',
        u.subscription ? u.subscription.max_devices : 0,
        u.devices_count || 0,
        u.created_at
      ].map(buildCsvCell).join(','));
    });
    downloadCsv('persiaping-users.csv', lines.join('\n'));
  }

  /* -------------------- TAB 3: Orders & Billing -------------------- */

  async function renderOrders(root) {
    var params = ['limit=100'];
    if (state.ordersStatus) params.push('status=' + encodeURIComponent(state.ordersStatus));
    if (state.ordersQuery) params.push('q=' + encodeURIComponent(state.ordersQuery));
    var orders = await api('/orders?' + params.join('&'));
    clearNode(root);

    var canFinance = hasRole('finance');
    var list = Array.isArray(orders) ? orders : [];
    var settledTotal = list.reduce(function (acc, o) {
      return acc + (o.status === 'paid' ? Number(o.amount_toman || 0) : 0);
    }, 0);

    var searchIn = el('input', {
      type: 'text',
      className: 'search-input',
      placeholder: 'Search order code or email...',
      value: state.ordersQuery
    });
    searchIn.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        state.ordersQuery = searchIn.value.trim();
        renderActiveTab();
      }
    });

    var statusBar = el('div', { className: 'chip-bar' }, [
      ['', 'All'],
      ['paid', 'Paid'],
      ['pending', 'Pending'],
      ['failed', 'Failed'],
      ['expired', 'Expired']
    ].map(function (pair) {
      return el('button', {
        type: 'button',
        className: 'chip-btn' + (state.ordersStatus === pair[0] ? ' active' : ''),
        text: pair[1],
        onClick: function () {
          state.ordersStatus = pair[0];
          renderActiveTab();
        }
      });
    }));

    var toolbar = el('div', { className: 'toolbar' }, [
      el('div', { className: 'toolbar-group' }, [
        searchIn,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          text: 'Search',
          onClick: function () {
            state.ordersQuery = searchIn.value.trim();
            renderActiveTab();
          }
        }),
        statusBar
      ]),
      el('div', { className: 'toolbar-group' }, [
        badgeEl('Settled: ' + formatToman(settledTotal), 'ok'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          text: 'Export CSV',
          onClick: function () { exportOrdersCsv(list); }
        }),
        canFinance
          ? el('button', {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              text: state.ordersShowManual ? 'Close Form' : '+ Record Manual Order',
              onClick: function () {
                state.ordersShowManual = !state.ordersShowManual;
                renderActiveTab();
              }
            })
          : null
      ])
    ]);

    var manualPanel = null;
    if (state.ordersShowManual && canFinance) {
      var results = await Promise.all([api('/users?limit=100'), api('/plans')]);
      var usersList = Array.isArray(results[0]) ? results[0] : [];
      var plansList = (Array.isArray(results[1]) ? results[1] : []).filter(function (p) { return p.is_active; });

      var userSel = el('select', null, usersList.length
        ? usersList.map(function (u) { return el('option', { value: u.id, text: u.email }); })
        : [el('option', { value: '', text: 'No users available' })]);
      var planSel = el('select', null, plansList.length
        ? plansList.map(function (p) {
            return el('option', { value: p.id, text: p.name_en + ' (' + formatToman(p.price_toman) + ')' });
          })
        : [el('option', { value: '', text: 'No active plans' })]);
      var methodSel = el('select', null, [
        el('option', { value: 'card_to_card', text: 'Card-to-Card' }),
        el('option', { value: 'bank_transfer', text: 'Bank Transfer' }),
        el('option', { value: 'manual', text: 'Manual Settlement' })
      ]);
      var noteIn = el('input', { type: 'text', placeholder: 'Receipt reference (optional)' });

      manualPanel = el('form', {
        className: 'inline-form-panel form-grid',
        onSubmit: async function (ev) {
          ev.preventDefault();
          if (!userSel.value || !planSel.value) {
            showToast('Select both a user and an active plan', 'err');
            return;
          }
          try {
            await api('/orders/manual', {
              method: 'POST',
              body: {
                user_id: userSel.value,
                plan_id: planSel.value,
                method: methodSel.value,
                note: noteIn.value.trim()
              }
            });
            state.ordersShowManual = false;
            showToast('Manual order recorded and subscription activated', 'ok');
            renderActiveTab();
          } catch (err) {
            showToast(err.message, 'err');
          }
        }
      }, [
        el('div', { className: 'field' }, [el('label', { text: 'User Account' }), userSel]),
        el('div', { className: 'field' }, [el('label', { text: 'Plan' }), planSel]),
        el('div', { className: 'field' }, [el('label', { text: 'Method' }), methodSel]),
        el('div', { className: 'field' }, [el('label', { text: 'Note' }), noteIn]),
        el('button', { type: 'submit', className: 'btn btn-primary', text: 'Record & Activate' })
      ]);
    }

    var tableContent = list.length === 0
      ? emptyStateBox('No data yet')
      : el('div', { className: 'table-wrap' }, [
          el('table', { className: 'data-table' }, [
            el('thead', null, el('tr', null, [
              el('th', { text: 'Order' }),
              el('th', { text: 'User & Plan' }),
              el('th', { text: 'Amount' }),
              el('th', { text: 'Method / Card' }),
              el('th', { text: 'Status' }),
              el('th', { className: 'align-right', text: 'Actions' })
            ])),
            el(
              'tbody',
              null,
              list.map(function (o) {
                var variant = o.status === 'paid' ? 'ok' : o.status === 'pending' ? 'warn' : 'danger';
                return el('tr', null, [
                  el('td', null, [
                    el('div', { className: 'cell-primary mono', text: o.order_code }),
                    el('div', { className: 'cell-sub', text: formatDateTime(o.created_at) })
                  ]),
                  el('td', null, [
                    el('div', { className: 'cell-primary', text: o.user_email || o.user_id }),
                    el('div', { className: 'cell-sub', text: o.plan_name_en || o.plan_code || o.plan_id })
                  ]),
                  el('td', null, [
                    el('div', { className: 'cell-primary mono', text: formatToman(o.amount_toman) }),
                    o.discount_toman > 0 ? el('div', { className: 'cell-sub', text: 'Discount: ' + formatToman(o.discount_toman) }) : null
                  ]),
                  el('td', { text: [o.method || o.gateway_provider || '-', o.masked_card].filter(Boolean).join(' · ') }),
                  el('td', null, badgeEl(o.status, variant)),
                  el('td', null, el('div', { className: 'actions-cell' }, [
                    o.status === 'pending' && canFinance
                      ? el('button', {
                          type: 'button',
                          className: 'btn btn-secondary btn-sm',
                          text: 'Verify & Activate',
                          onClick: async function () {
                            try {
                              await api('/orders/' + encodeURIComponent(o.id) + '/mark-paid', {
                                method: 'POST',
                                body: { method: 'manual_verify', note: 'Verified in admin console' }
                              });
                              showToast('Order ' + o.order_code + ' marked paid & activated', 'ok');
                              renderActiveTab();
                            } catch (err) {
                              showToast(err.message, 'err');
                            }
                          }
                        })
                      : el('span', { className: 'muted-sm', text: o.paid_at ? 'Paid ' + formatDateTime(o.paid_at) : '—' })
                  ]))
                ]);
              })
            )
          ])
        ]);

    root.appendChild(el('div', { className: 'card' }, [toolbar, manualPanel, tableContent]));
  }

  function exportOrdersCsv(rows) {
    if (!rows.length) {
      showToast('No data yet to export', 'err');
      return;
    }
    var lines = [['order_code', 'user_email', 'plan', 'amount_toman', 'status', 'method', 'created_at', 'paid_at'].join(',')];
    rows.forEach(function (o) {
      lines.push([
        o.order_code,
        o.user_email || o.user_id,
        o.plan_name_en || o.plan_id,
        o.amount_toman,
        o.status,
        o.method || o.gateway_provider || '',
        o.created_at,
        o.paid_at || ''
      ].map(buildCsvCell).join(','));
    });
    downloadCsv('persiaping-orders.csv', lines.join('\n'));
  }

  /* -------------------- TAB 4: Plans, Trial & Support -------------------- */

  async function renderPlans(root) {
    var results = await Promise.all([
      api('/plans'),
      api('/settings/trial'),
      api('/settings/support'),
      state.overviewCache ? Promise.resolve(state.overviewCache) : api('/overview')
    ]);
    var plans = Array.isArray(results[0]) ? results[0] : [];
    var trial = results[1] || {};
    var support = results[2] || {};
    var overview = results[3] || {};
    updateLiveStrip(overview);
    clearNode(root);

    var canFinance = hasRole('finance');
    var canTrial = hasRole('finance', 'operations');
    var canSupport = hasRole('operations', 'support');

    var addPlanPanel = null;
    if (state.plansShowAdd && canFinance) {
      var codeIn = el('input', { type: 'text', placeholder: 'monthly_1u', required: true });
      var nameEnIn = el('input', { type: 'text', placeholder: 'Monthly Unlimited — 1 User', required: true });
      var nameFaIn = el('input', { type: 'text', placeholder: 'ماهانه نامحدود — ۱ کاربره', required: true });
      var durIn = el('input', { type: 'number', value: '30', min: '1', max: '365', required: true });
      var devIn = el('select', null, [
        el('option', { value: '1', text: '1 User (1 slot)' }),
        el('option', { value: '2', text: '2 Users (2 slots)' }),
        el('option', { value: '3', text: '3 Users (3 slots)' }),
        el('option', { value: '4', text: '4 Users (4 slots)' }),
        el('option', { value: '5', text: '5 Users (5 slots)' })
      ]);
      var priceIn = el('input', { type: 'number', value: '180000', min: '1000', required: true });

      addPlanPanel = el('form', {
        className: 'inline-form-panel stack-md',
        onSubmit: async function (ev) {
          ev.preventDefault();
          try {
            await api('/plans', {
              method: 'POST',
              body: {
                code: codeIn.value.trim(),
                name_en: nameEnIn.value.trim(),
                name_fa: nameFaIn.value.trim(),
                duration_days: Number(durIn.value),
                max_devices: Number(devIn.value),
                price_toman: Number(priceIn.value),
                group_ids: [1, 6, 7],
                is_active: true
              }
            });
            state.plansShowAdd = false;
            showToast('Subscription plan created', 'ok');
            renderActiveTab();
          } catch (err) {
            showToast(err.message, 'err');
          }
        }
      }, [
        el('div', { className: 'form-grid' }, [
          el('div', { className: 'field' }, [el('label', { text: 'Plan Code' }), codeIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Name (EN)' }), nameEnIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Name (FA)' }), nameFaIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Duration (Days)' }), durIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Device Slots' }), devIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Price (Toman)' }), priceIn])
        ]),
        el('div', { className: 'row-gap' }, [
          el('button', { type: 'submit', className: 'btn btn-primary btn-sm', text: 'Create Plan' })
        ])
      ]);
    }

    var plansCard = el('div', { className: 'card' }, [
      el('div', { className: 'card-head' }, [
        el('div', null, [
          el('h2', { className: 'card-title', text: 'Unlimited Plans (Toman)' }),
          el('p', { className: 'card-desc', text: 'Per-plan device slots (authoritative) · All server groups [1, 6, 7] · Tetra98 settlement' })
        ]),
        canFinance
          ? el('button', {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              text: state.plansShowAdd ? 'Close' : '+ New Plan',
              onClick: function () {
                state.plansShowAdd = !state.plansShowAdd;
                renderActiveTab();
              }
            })
          : null
      ]),
      addPlanPanel,
      plans.length === 0
        ? emptyStateBox('No data yet')
        : el(
            'div',
            null,
            plans.map(function (p) {
              var priceEdit = el('input', { type: 'number', value: String(p.price_toman), min: '1000', disabled: !canFinance });
              var devEdit = el(
                'select',
                { disabled: !canFinance, 'aria-label': 'Max devices for ' + p.name_en },
                [1, 2, 3, 4, 5].map(function (n) {
                  return el('option', {
                    value: String(n),
                    text: n + (n === 1 ? ' Slot' : ' Slots'),
                    selected: Number(p.max_devices) === n
                  });
                })
              );
              return el('div', { className: 'plan-row' }, [
                el('div', { className: 'row-between' }, [
                  el('div', null, [
                    el('div', { className: 'cell-primary', text: p.name_en }),
                    el('div', { className: 'cell-sub' }, [
                      p.duration_days + 'd · ' + p.max_devices + (p.max_devices === 1 ? ' Slot · ' : ' Slots · '),
                      el('span', { dir: 'rtl', text: p.name_fa })
                    ])
                  ]),
                  el('div', { className: 'row-gap' }, [
                    el('span', { className: 'plan-price', text: formatToman(p.price_toman) }),
                    badgeEl(p.is_active ? 'Active' : 'Paused', p.is_active ? 'ok' : 'neutral')
                  ])
                ]),
                el('div', { className: 'row-gap' }, [
                  el('div', { className: 'flex-1' }, priceEdit),
                  el('div', null, devEdit),
                  canFinance
                    ? el('button', {
                        type: 'button',
                        className: 'btn btn-primary btn-sm',
                        text: 'Save Plan',
                        onClick: async function () {
                          try {
                            await api('/plans/' + encodeURIComponent(p.id), {
                              method: 'PUT',
                              body: {
                                price_toman: Number(priceEdit.value),
                                max_devices: Number(devEdit.value)
                              }
                            });
                            showToast('Updated plan ' + p.name_en, 'ok');
                            renderActiveTab();
                          } catch (err) {
                            showToast(err.message, 'err');
                          }
                        }
                      })
                    : null,
                  canFinance
                    ? el('button', {
                        type: 'button',
                        className: 'btn btn-secondary btn-sm',
                        text: p.is_active ? 'Pause' : 'Activate',
                        onClick: async function () {
                          try {
                            await api('/plans/' + encodeURIComponent(p.id), {
                              method: 'PUT',
                              body: { is_active: !p.is_active }
                            });
                            showToast((p.is_active ? 'Paused ' : 'Activated ') + p.name_en, 'ok');
                            renderActiveTab();
                          } catch (err) {
                            showToast(err.message, 'err');
                          }
                        }
                      })
                    : null
                ])
              ]);
            })
          )
    ]);

    var trialDaysIn = el('input', { type: 'number', value: String(trial.trial_days || 3), min: '1', max: '30', disabled: !canTrial });
    var trialDailyIn = el('input', { type: 'number', value: String(trial.trial_daily_mb || 1024), min: '100', max: '102400', disabled: !canTrial });
    var postTrialIn = el('input', { type: 'number', value: String(trial.post_trial_daily_mb || 100), min: '10', max: '10240', disabled: !canTrial });
    var trialEnabledChk = el('input', { type: 'checkbox', checked: Boolean(trial.trial_enabled !== false), disabled: !canTrial });
    var noLogsChk = el('input', { type: 'checkbox', checked: Boolean(trial.show_no_logs_claim !== false), disabled: !canTrial });

    var trialCard = el('form', {
      className: 'card stack-md',
      onSubmit: async function (ev) {
        ev.preventDefault();
        try {
          await api('/settings/trial', {
            method: 'PUT',
            body: {
              trial_enabled: trialEnabledChk.checked,
              trial_days: Number(trialDaysIn.value),
              trial_daily_mb: Number(trialDailyIn.value),
              post_trial_daily_mb: Number(postTrialIn.value),
              show_no_logs_claim: noLogsChk.checked
            }
          });
          showToast('Trial and post-trial allowance policy saved', 'ok');
          renderActiveTab();
        } catch (err) {
          showToast(err.message, 'err');
        }
      }
    }, [
      el('div', null, [
        el('h2', { className: 'card-title', text: 'Smart Free Trial & Daily Allowance' }),
        el('p', { className: 'card-desc', text: 'Phase 1: 3 days @ 1 GiB/day → Phase 2: 100 MiB/day free forever · Groups [1, 6] only (Gaming excluded)' })
      ]),
      el('div', { className: 'form-grid-3' }, [
        el('div', { className: 'field' }, [el('label', { text: 'Trial Days' }), trialDaysIn]),
        el('div', { className: 'field' }, [el('label', { text: 'Trial Daily (MiB)' }), trialDailyIn]),
        el('div', { className: 'field' }, [el('label', { text: 'Post-Trial (MiB)' }), postTrialIn])
      ]),
      el('label', { className: 'checkbox-row' }, [
        trialEnabledChk,
        el('span', { text: 'Enable automatic two-phase trial & post-trial free allowance' })
      ]),
      el('label', { className: 'checkbox-row' }, [
        noLogsChk,
        el('span', { text: 'Expose SHOW_NO_LOGS_CLAIM privacy badge in mobile app' })
      ]),
      canTrial
        ? el('div', null, [el('button', { type: 'submit', className: 'btn btn-primary', text: 'Save Trial Settings' })])
        : null
    ]);

    var gw = overview.gateway || {};
    var gwCard = el('div', { className: 'card stack-sm' }, [
      el('div', { className: 'row-between' }, [
        el('div', null, [
          el('h2', { className: 'card-title', text: 'Tetra98 v1 Payment Gateway' }),
          el('p', { className: 'card-desc', text: 'IRR conversion (Toman × 10) & HMAC-SHA256 webhook verification' })
        ]),
        badgeEl(String(gw.mode || 'live').toUpperCase(), gw.mode === 'sandbox' ? 'warn' : 'ok')
      ]),
      el('div', { className: 'row-gap' }, [
        badgeEl(gw.configured ? 'API Key Configured' : 'API Key Missing', gw.configured ? 'ok' : 'danger'),
        badgeEl(gw.webhook_configured ? 'HMAC Webhook Set' : 'Webhook Secret Missing', gw.webhook_configured ? 'ok' : 'warn')
      ]),
      el('p', { className: 'muted-sm', text: 'Gateway credentials are managed exclusively via server environment variables and are never exposed to browsers.' })
    ]);

    var supportIn = el('input', {
      type: 'url',
      value: support.support_telegram_url || '',
      placeholder: 'https://t.me/Echclub_Admin',
      disabled: !canSupport
    });
    var supportCard = el('form', {
      className: 'card stack-md',
      onSubmit: async function (ev) {
        ev.preventDefault();
        try {
          await api('/settings/support', {
            method: 'PUT',
            body: { support_telegram_url: supportIn.value.trim() }
          });
          showToast('Telegram support link saved', 'ok');
          renderActiveTab();
        } catch (err) {
          showToast(err.message, 'err');
        }
      }
    }, [
      el('div', { className: 'row-gap' }, [
        iconWell('send', 'well-blue'),
        el('div', null, [
          el('h2', { className: 'card-title', text: 'Telegram Support Destination' }),
          el('p', { className: 'card-desc', text: 'Synced live to mobile app Settings and Account support actions (https://t.me/...)' })
        ])
      ]),
      el('div', { className: 'row-gap' }, [
        el('div', { className: 'flex-1' }, supportIn),
        canSupport ? el('button', { type: 'submit', className: 'btn btn-primary', text: 'Save Support Link' }) : null
      ])
    ]);

    root.appendChild(el('div', { className: 'two-col-equal' }, [
      plansCard,
      el('div', { className: 'stack-lg' }, [trialCard, gwCard])
    ]));
    root.appendChild(supportCard);
  }

  /* -------------------- TAB 5: Upstream Probed Catalog (No Fake Node Controls) -------------------- */

  async function renderCatalog(root) {
    var cat = await api('/catalog');
    clearNode(root);

    var canOps = hasRole('operations');
    var categories = Array.isArray(cat.categories) ? cat.categories : [];

    var statusBanner = el('div', { className: 'card stack-md' }, [
      el('div', { className: 'row-between' }, [
        el('div', { className: 'row-gap' }, [
          iconWell('globe', cat.panel_reachable ? 'well-emerald' : cat.panel_configured ? 'well-amber' : 'well-danger'),
          el('div', null, [
            el('h2', { className: 'card-title', text: 'Upstream Reseller Panel Catalog' }),
            el('p', {
              className: 'card-desc',
              text: 'Read-only normalized inventory probed from upstream reseller groups [1, 6, 7]. Node-level edits are intentionally disabled.'
            })
          ])
        ]),
        el('div', { className: 'row-gap' }, [
          canOps
            ? el('button', {
                type: 'button',
                className: 'btn btn-primary btn-sm',
                text: 'Probe Upstream Now',
                onClick: async function () {
                  try {
                    var r = await api('/servers/probe', { method: 'POST' });
                    showToast('Probed ' + (r.probed_servers || 0) + ' server(s) · status: ' + r.status, 'ok');
                    renderActiveTab();
                  } catch (err) {
                    showToast(err.message, 'err');
                  }
                }
              })
            : null,
          canOps
            ? el('button', {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                text: 'Retry Failed Revocations (' + (cat.failed_revocations || 0) + ')',
                onClick: async function () {
                  try {
                    var s = await api('/panel/retry-revocations', { method: 'POST' });
                    showToast('Attempted ' + s.attempted + ': ' + s.succeeded + ' succeeded, ' + s.failed + ' failed', 'ok');
                    renderActiveTab();
                  } catch (err) {
                    showToast(err.message, 'err');
                  }
                }
              })
            : null
        ])
      ]),
      el('div', { className: 'row-gap' }, [
        badgeEl(
          !cat.panel_configured ? 'Panel Not Configured' : cat.panel_reachable ? 'Panel Reachable' : 'Panel Awaiting Probe / Degraded',
          cat.panel_reachable ? 'ok' : cat.panel_configured ? 'warn' : 'danger'
        ),
        badgeEl('Circuit: ' + (cat.circuit || 'closed'), cat.circuit === 'closed' ? 'ok' : 'danger'),
        badgeEl('Last probe: ' + formatDateTime(cat.last_probe_at), 'neutral'),
        badgeEl('Total probed: ' + (cat.total_servers || 0), 'blue')
      ])
    ]);

    var flatServers = [];
    categories.forEach(function (c) {
      (c.servers || []).forEach(function (srv) {
        flatServers.push(Object.assign({}, srv, {
          category_slug: c.slug,
          category_name: c.name_en || c.slug
        }));
      });
    });

    var chipItems = [{ slug: 'all', label: 'All (' + flatServers.length + ')' }].concat(
      categories.map(function (c) {
        return { slug: c.slug, label: (c.name_en || c.slug) + ' (' + (c.servers ? c.servers.length : 0) + ')' };
      })
    );

    var filteredServers = state.catalogCategory === 'all'
      ? flatServers
      : flatServers.filter(function (s) { return s.category_slug === state.catalogCategory; });

    var inventoryCard = el('div', { className: 'card stack-md' }, [
      el('div', { className: 'row-between' }, [
        el('h2', { className: 'card-title', text: 'Normalized Probed Servers' }),
        el('div', { className: 'chip-bar' }, chipItems.map(function (ci) {
          return el('button', {
            type: 'button',
            className: 'chip-btn' + (state.catalogCategory === ci.slug ? ' active' : ''),
            text: ci.label,
            onClick: function () {
              state.catalogCategory = ci.slug;
              renderActiveTab();
            }
          });
        }))
      ]),
      filteredServers.length === 0
        ? emptyStateBox('No data yet')
        : el('div', { className: 'table-wrap' }, [
            el('table', { className: 'data-table' }, [
              el('thead', null, el('tr', null, [
                el('th', { text: 'Display Label' }),
                el('th', { text: 'Category' }),
                el('th', { text: 'Country' }),
                el('th', { text: 'Upstream Group' }),
                el('th', { text: 'Protocol' })
              ])),
              el(
                'tbody',
                null,
                filteredServers.map(function (srv) {
                  var isIran = srv.category_slug === 'iran' || srv.country_code === 'IR' || Number(srv.group_id) === 6;
                  return el('tr', null, [
                    el('td', null, [
                      el('div', { className: 'cell-primary', text: srv.display_name_en || srv.label || srv.id }),
                      isIran ? el('div', { className: 'cell-sub', text: 'Neutral Shield icon · For Iranians abroad' }) : null
                    ]),
                    el('td', null, badgeEl(srv.category_name, isIran ? 'blue' : srv.category_slug === 'gaming' ? 'warn' : 'neutral')),
                    el('td', { text: isIran ? 'Shield (No IR Flag)' : (srv.country_code || '—') }),
                    el('td', null, el('span', { className: 'mono', text: 'Group ' + (srv.group_id || '-') })),
                    el('td', { text: srv.protocol || srv.type || 'sing-box' })
                  ]);
                })
              )
            ])
          ])
    ]);

    root.appendChild(statusBanner);
    root.appendChild(inventoryCard);
  }

  /* -------------------- TAB 6: Promos & Broadcast (Backed by Real /v1/orders + /v1/app-config) -------------------- */

  async function renderGrowth(root) {
    var results = await Promise.all([api('/promos'), api('/settings/remote-config')]);
    var promos = Array.isArray(results[0]) ? results[0] : [];
    var rc = results[1] || {};
    clearNode(root);

    var canPromos = hasRole('finance', 'operations');
    var canRc = hasRole('operations');

    var addPromoForm = null;
    if (state.promosShowAdd && canPromos) {
      var pCode = el('input', { type: 'text', placeholder: 'NOWRUZ20', required: true });
      var pKind = el('select', null, [
        el('option', { value: 'percent', text: 'Percent Discount (%)' }),
        el('option', { value: 'bonus_days', text: 'Bonus Days (+days)' })
      ]);
      var pVal = el('input', { type: 'number', value: '20', min: '1', max: '90', required: true });
      var pMax = el('input', { type: 'number', value: '200', min: '1', required: true });

      addPromoForm = el('form', {
        className: 'inline-form-panel form-grid',
        onSubmit: async function (ev) {
          ev.preventDefault();
          try {
            await api('/promos', {
              method: 'POST',
              body: {
                code: pCode.value.trim().toUpperCase(),
                kind: pKind.value,
                value: Number(pVal.value),
                max_uses: Number(pMax.value),
                is_active: true
              }
            });
            state.promosShowAdd = false;
            showToast('Promo code created', 'ok');
            renderActiveTab();
          } catch (err) {
            showToast(err.message, 'err');
          }
        }
      }, [
        el('div', { className: 'field' }, [el('label', { text: 'Code' }), pCode]),
        el('div', { className: 'field' }, [el('label', { text: 'Type' }), pKind]),
        el('div', { className: 'field' }, [el('label', { text: 'Value (1-90)' }), pVal]),
        el('div', { className: 'field' }, [el('label', { text: 'Max Uses' }), pMax]),
        el('button', { type: 'submit', className: 'btn btn-primary', text: 'Create Promo' })
      ]);
    }

    var promosCard = el('div', { className: 'card stack-md' }, [
      el('div', { className: 'card-head' }, [
        el('div', null, [
          el('h2', { className: 'card-title', text: 'Promo Codes' }),
          el('p', { className: 'card-desc', text: 'Atomically redeemed in /v1/orders with max-use protection' })
        ]),
        canPromos
          ? el('button', {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              text: state.promosShowAdd ? 'Close' : '+ New Promo',
              onClick: function () {
                state.promosShowAdd = !state.promosShowAdd;
                renderActiveTab();
              }
            })
          : null
      ]),
      addPromoForm,
      promos.length === 0
        ? emptyStateBox('No data yet')
        : el('div', { className: 'table-wrap' }, [
            el('table', { className: 'data-table' }, [
              el('thead', null, el('tr', null, [
                el('th', { text: 'Code' }),
                el('th', { text: 'Reward' }),
                el('th', { text: 'Usage' }),
                el('th', { text: 'State' }),
                el('th', { className: 'align-right', text: 'Actions' })
              ])),
              el(
                'tbody',
                null,
                promos.map(function (pr) {
                  return el('tr', null, [
                    el('td', { className: 'cell-primary mono', text: pr.code }),
                    el('td', { text: pr.kind === 'percent' ? pr.value + '% off' : '+' + pr.value + ' bonus days' }),
                    el('td', { className: 'mono', text: pr.used_count + ' / ' + pr.max_uses }),
                    el('td', null, badgeEl(pr.is_active ? 'Active' : 'Paused', pr.is_active ? 'ok' : 'neutral')),
                    el('td', null, el('div', { className: 'actions-cell' }, [
                      canPromos
                        ? el('button', {
                            type: 'button',
                            className: 'btn-link',
                            text: pr.is_active ? 'Pause' : 'Enable',
                            onClick: async function () {
                              try {
                                await api('/promos/' + encodeURIComponent(pr.id), {
                                  method: 'PATCH',
                                  body: { is_active: !pr.is_active }
                                });
                                showToast('Updated promo ' + pr.code, 'ok');
                                renderActiveTab();
                              } catch (err) {
                                showToast(err.message, 'err');
                              }
                            }
                          })
                        : null,
                      canPromos
                        ? el('button', {
                            type: 'button',
                            className: 'btn-link btn-link-danger',
                            text: 'Delete',
                            onClick: async function () {
                              try {
                                await api('/promos/' + encodeURIComponent(pr.id), { method: 'DELETE' });
                                showToast('Deleted promo ' + pr.code, 'ok');
                                renderActiveTab();
                              } catch (err) {
                                showToast(err.message, 'err');
                              }
                            }
                          })
                        : null
                    ]))
                  ]);
                })
              )
            ])
          ])
    ]);

    var otpChk = el('input', { type: 'checkbox', checked: Boolean(rc.email_otp_enabled), disabled: !canRc });
    var minVerIn = el('input', { type: 'text', value: rc.min_supported_version || '1.0.0', disabled: !canRc });
    var latestVerIn = el('input', { type: 'text', value: rc.latest_version || '1.0.0', disabled: !canRc });
    var forceUpdChk = el('input', { type: 'checkbox', checked: Boolean(rc.force_update), disabled: !canRc });
    var maintChk = el('input', { type: 'checkbox', checked: Boolean(rc.maintenance_mode), disabled: !canRc });
    var maintMsgIn = el('input', { type: 'text', value: rc.maintenance_message || '', placeholder: 'Optional maintenance message', disabled: !canRc });
    var bannerChk = el('input', { type: 'checkbox', checked: Boolean(rc.broadcast_banner_enabled), disabled: !canRc });
    var bannerFaIn = el('input', { type: 'text', value: rc.broadcast_banner_fa || '', placeholder: 'Persian banner text', disabled: !canRc });
    var bannerEnIn = el('input', { type: 'text', value: rc.broadcast_banner_en || '', placeholder: 'English banner text', disabled: !canRc });

    var rcCard = el('form', {
      className: 'card stack-md',
      onSubmit: async function (ev) {
        ev.preventDefault();
        try {
          await api('/settings/remote-config', {
            method: 'PUT',
            body: {
              email_otp_enabled: otpChk.checked,
              min_supported_version: minVerIn.value.trim(),
              latest_version: latestVerIn.value.trim(),
              force_update: forceUpdChk.checked,
              maintenance_mode: maintChk.checked,
              maintenance_message: maintMsgIn.value.trim(),
              broadcast_banner_enabled: bannerChk.checked,
              broadcast_banner_fa: bannerFaIn.value.trim(),
              broadcast_banner_en: bannerEnIn.value.trim()
            }
          });
          showToast('Remote app configuration saved', 'ok');
          renderActiveTab();
        } catch (err) {
          showToast(err.message, 'err');
        }
      }
    }, [
      el('div', null, [
        el('h2', { className: 'card-title', text: 'Remote App Config & Broadcast' }),
        el('p', { className: 'card-desc', text: 'Controls mobile app gates, Email OTP toggle, and bilingual announcement banners' })
      ]),
      el('div', { className: 'form-grid' }, [
        el('div', { className: 'field' }, [el('label', { text: 'Min Supported Version' }), minVerIn]),
        el('div', { className: 'field' }, [el('label', { text: 'Latest Version' }), latestVerIn]),
        el('div', { className: 'field' }, [el('label', { text: 'Maintenance Message' }), maintMsgIn])
      ]),
      el('div', { className: 'form-grid' }, [
        el('div', { className: 'field' }, [el('label', { text: 'Broadcast Banner (FA)' }), bannerFaIn]),
        el('div', { className: 'field' }, [el('label', { text: 'Broadcast Banner (EN)' }), bannerEnIn])
      ]),
      el('label', { className: 'checkbox-row' }, [otpChk, el('span', { text: 'Enable Email OTP login in mobile app' })]),
      el('label', { className: 'checkbox-row' }, [forceUpdChk, el('span', { text: 'Require Force Update below min supported version' })]),
      el('label', { className: 'checkbox-row' }, [maintChk, el('span', { text: 'Enable Maintenance Kill-Switch (blocks app launch)' })]),
      el('label', { className: 'checkbox-row' }, [bannerChk, el('span', { text: 'Show broadcast announcement banner in mobile app' })]),
      canRc ? el('div', null, [el('button', { type: 'submit', className: 'btn btn-primary', text: 'Save Remote Config' })]) : null
    ]);

    root.appendChild(promosCard);
    root.appendChild(rcCard);
  }

  /* -------------------- TAB 7: Category Rules & Live Normalizer Preview -------------------- */

  async function renderRules(root) {
    var rules = await api('/category-rules');
    clearNode(root);

    var canOps = hasRole('operations');
    var list = Array.isArray(rules) ? rules : [];

    var slugIn = el('input', { type: 'text', placeholder: 'streaming', required: true });
    var nameEnIn = el('input', { type: 'text', placeholder: 'Streaming', required: true });
    var nameFaIn = el('input', { type: 'text', placeholder: 'استریم', required: true });
    var matchTypeSel = el('select', null, [
      el('option', { value: 'regex', text: 'regex' }),
      el('option', { value: 'group_id', text: 'group_id' }),
      el('option', { value: 'compound_flags', text: 'compound_flags' })
    ]);
    var matchValIn = el('input', { type: 'text', placeholder: 'Regex or group ID', required: true });
    var priorityIn = el('input', { type: 'number', value: '80', min: '0', max: '1000' });

    var addRuleForm = canOps
      ? el('form', {
          className: 'inline-form-panel form-grid',
          onSubmit: async function (ev) {
            ev.preventDefault();
            try {
              await api('/category-rules', {
                method: 'POST',
                body: {
                  category_slug: slugIn.value.trim().toLowerCase(),
                  name_en: nameEnIn.value.trim(),
                  name_fa: nameFaIn.value.trim(),
                  match_type: matchTypeSel.value,
                  match_value: matchValIn.value.trim(),
                  priority: Number(priorityIn.value || 50),
                  sort_order: 10,
                  is_active: true
                }
              });
              showToast('Category rule added', 'ok');
              renderActiveTab();
            } catch (err) {
              showToast(err.message, 'err');
            }
          }
        }, [
          el('div', { className: 'field' }, [el('label', { text: 'Slug' }), slugIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Name (EN)' }), nameEnIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Name (FA)' }), nameFaIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Match Type' }), matchTypeSel]),
          el('div', { className: 'field' }, [el('label', { text: 'Pattern / Group' }), matchValIn]),
          el('div', { className: 'field' }, [el('label', { text: 'Priority' }), priorityIn]),
          el('button', { type: 'submit', className: 'btn btn-primary', text: '+ Add Rule' })
        ])
      : null;

    var rulesCard = el('div', { className: 'card stack-md' }, [
      el('div', null, [
        el('h2', { className: 'card-title', text: 'Category Mapping Rules' }),
        el('p', { className: 'card-desc', text: 'Stored in PostgreSQL · Empty categories are automatically hidden from the mobile app' })
      ]),
      list.length === 0
        ? emptyStateBox('No data yet')
        : el('div', { className: 'table-wrap' }, [
            el('table', { className: 'data-table' }, [
              el('thead', null, el('tr', null, [
                el('th', { text: 'Category' }),
                el('th', { text: 'Match Type' }),
                el('th', { text: 'Pattern / Group' }),
                el('th', { text: 'Priority' }),
                el('th', { text: 'State' }),
                el('th', { className: 'align-right', text: 'Actions' })
              ])),
              el(
                'tbody',
                null,
                list.map(function (r) {
                  return el('tr', null, [
                    el('td', null, [
                      el('div', { className: 'cell-primary', text: r.name_en + ' · ' + r.name_fa }),
                      r.subtitle_en ? el('div', { className: 'cell-sub', text: r.subtitle_en }) : null
                    ]),
                    el('td', { className: 'mono', text: r.match_type }),
                    el('td', { className: 'mono', text: r.match_value }),
                    el('td', { className: 'mono', text: String(r.priority) }),
                    el('td', null, badgeEl(r.is_active ? 'Active' : 'Paused', r.is_active ? 'ok' : 'neutral')),
                    el('td', null, el('div', { className: 'actions-cell' }, [
                      canOps
                        ? el('button', {
                            type: 'button',
                            className: 'btn-link',
                            text: r.is_active ? 'Pause' : 'Enable',
                            onClick: async function () {
                              try {
                                await api('/category-rules/' + encodeURIComponent(r.id), {
                                  method: 'PUT',
                                  body: {
                                    category_slug: r.category_slug,
                                    name_fa: r.name_fa,
                                    name_en: r.name_en,
                                    subtitle_fa: r.subtitle_fa,
                                    subtitle_en: r.subtitle_en,
                                    match_type: r.match_type,
                                    match_value: r.match_value,
                                    priority: r.priority,
                                    sort_order: r.sort_order,
                                    is_active: !r.is_active
                                  }
                                });
                                showToast('Updated rule ' + r.category_slug, 'ok');
                                renderActiveTab();
                              } catch (err) {
                                showToast(err.message, 'err');
                              }
                            }
                          })
                        : null,
                      canOps
                        ? el('button', {
                            type: 'button',
                            className: 'btn-link btn-link-danger',
                            text: 'Delete',
                            onClick: async function () {
                              try {
                                await api('/category-rules/' + encodeURIComponent(r.id), { method: 'DELETE' });
                                showToast('Deleted rule ' + r.category_slug, 'ok');
                                renderActiveTab();
                              } catch (err) {
                                showToast(err.message, 'err');
                              }
                            }
                          })
                        : null
                    ]))
                  ]);
                })
              )
            ])
          ]),
      addRuleForm
    ]);

    var previewResultsWrap = el('div', { className: 'stack-sm' });

    function renderNormalizerOutput() {
      clearNode(previewResultsWrap);
      if (!state.normalizerResult) {
        previewResultsWrap.appendChild(emptyStateBox('Click "Run Live Normalizer" to test active DB rules'));
        return;
      }
      var cats = Array.isArray(state.normalizerResult.categories) ? state.normalizerResult.categories : [];
      var rows = [];
      var iranFlagLeaked = false;
      cats.forEach(function (c) {
        (c.servers || []).forEach(function (srv) {
          var serialized = JSON.stringify(srv);
          if (containsIranFlag(serialized)) iranFlagLeaked = true;
          rows.push({
            category: c.name_en || c.slug,
            slug: c.slug,
            label: srv.display_name_en || srv.label || srv.id,
            group_id: srv.group_id,
            flag: srv.country_code === 'IR' || c.slug === 'iran' ? 'Neutral Shield' : (srv.country_code || '—')
          });
        });
      });

      previewResultsWrap.appendChild(el('div', { className: 'row-gap' }, [
        badgeEl(iranFlagLeaked ? 'Iran Flag Detected!' : 'Zero Iran Flag Verified', iranFlagLeaked ? 'danger' : 'ok'),
        badgeEl(rows.length + ' normalized server(s)', 'blue')
      ]));

      if (rows.length === 0) {
        previewResultsWrap.appendChild(emptyStateBox('No data yet'));
        return;
      }

      previewResultsWrap.appendChild(el('div', { className: 'table-wrap' }, [
        el('table', { className: 'data-table' }, [
          el('thead', null, el('tr', null, [
            el('th', { text: 'Output Label' }),
            el('th', { text: 'Assigned Category' }),
            el('th', { text: 'Group' }),
            el('th', { text: 'Badge' })
          ])),
          el(
            'tbody',
            null,
            rows.map(function (row) {
              return el('tr', null, [
                el('td', { className: 'cell-primary', text: row.label }),
                el('td', null, badgeEl(row.category, row.slug === 'iran' ? 'blue' : 'neutral')),
                el('td', { className: 'mono', text: 'Group ' + row.group_id }),
                el('td', { text: row.flag })
              ]);
            })
          )
        ])
      ]));
    }

    var newTagIn = el('input', { type: 'text', placeholder: 'e.g. 🇫🇷 France Paris #2 [Vless]' });
    var newGrpSel = el('select', null, [
      el('option', { value: '1', text: 'Group 1 (Global)' }),
      el('option', { value: '6', text: 'Group 6 (Iran Gateway)' }),
      el('option', { value: '7', text: 'Group 7 (Gaming)' })
    ]);

    var sampleList = el('div', { className: 'stack-sm' }, state.normalizerSamples.map(function (s, idx) {
      return el('div', { className: 'status-row' }, [
        el('div', null, [
          el('div', { className: 'status-title', text: s.tag }),
          el('div', { className: 'status-detail mono', text: 'Group ' + s.group_id + ' · ' + s.type })
        ]),
        el('button', {
          type: 'button',
          className: 'btn-link btn-link-danger',
          text: 'Remove',
          onClick: function () {
            state.normalizerSamples.splice(idx, 1);
            renderActiveTab();
          }
        })
      ]);
    }));

    var normalizerCard = el('div', { className: 'card stack-md' }, [
      el('div', { className: 'row-between' }, [
        el('div', null, [
          el('h2', { className: 'card-title', text: 'Live Server Normalizer Preview' }),
          el('p', { className: 'card-desc', text: 'Runs active PostgreSQL rules via POST /admin/api/normalizer/preview and verifies zero Iran flag leakage' })
        ]),
        el('div', { className: 'chip-bar' }, [
          el('button', {
            type: 'button',
            className: 'chip-btn' + (state.normalizerAudience === 'paid' ? ' active' : ''),
            text: 'Paid (Groups 1, 6, 7)',
            onClick: function () {
              state.normalizerAudience = 'paid';
              renderActiveTab();
            }
          }),
          el('button', {
            type: 'button',
            className: 'chip-btn' + (state.normalizerAudience === 'trial' ? ' active' : ''),
            text: 'Trial (Groups 1, 6 only)',
            onClick: function () {
              state.normalizerAudience = 'trial';
              renderActiveTab();
            }
          })
        ])
      ]),
      sampleList,
      el('div', { className: 'form-grid' }, [
        el('div', { className: 'field' }, [el('label', { text: 'Sample Raw Outbound Tag' }), newTagIn]),
        el('div', { className: 'field' }, [el('label', { text: 'Upstream Group' }), newGrpSel]),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary',
          text: '+ Add Sample',
          onClick: function () {
            if (!newTagIn.value.trim()) return;
            state.normalizerSamples.push({ tag: newTagIn.value.trim(), group_id: Number(newGrpSel.value), type: 'vless' });
            renderActiveTab();
          }
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          text: 'Run Live Normalizer',
          onClick: async function () {
            try {
              var allowed = state.normalizerAudience === 'trial' ? [1, 6] : [1, 6, 7];
              var payload = state.normalizerSamples.filter(function (s) {
                return allowed.indexOf(Number(s.group_id)) !== -1;
              });
              state.normalizerResult = await api('/normalizer/preview', { method: 'POST', body: payload });
              renderNormalizerOutput();
              showToast('Normalizer dry-run completed', 'ok');
            } catch (err) {
              showToast(err.message, 'err');
            }
          }
        })
      ]),
      previewResultsWrap
    ]);

    renderNormalizerOutput();
    root.appendChild(rulesCard);
    root.appendChild(normalizerCard);
  }

  /* -------------------- TAB 8: RBAC & Security (No Mock Role Switcher!) -------------------- */

  async function renderSecurity(root) {
    var isSuper = hasRole();
    var calls = [
      api('/settings/security'),
      api('/audit-logs?limit=100' + (state.auditQuery ? '&q=' + encodeURIComponent(state.auditQuery) : ''))
    ];
    if (isSuper) calls.push(api('/operators'));

    var results = await Promise.all(calls);
    var policy = results[0] || {};
    var logs = Array.isArray(results[1]) ? results[1] : [];
    var operators = isSuper && Array.isArray(results[2]) ? results[2] : null;
    clearNode(root);

    var roleBanner = el('div', { className: 'card row-between' }, [
      el('div', { className: 'row-gap' }, [
        iconWell('shield', 'well-blue'),
        el('div', null, [
          el('h2', { className: 'card-title', text: 'Authenticated Session Role: ' + formatRoleLabel(state.admin && state.admin.role) }),
          el('p', { className: 'card-desc', text: 'Permissions are enforced strictly server-side from your signed admin JWT. Mandatory TOTP 2FA cannot be disabled.' })
        ])
      ]),
      badgeEl('2FA Always Enforced', 'ok')
    ]);

    var opCard;
    if (!isSuper) {
      opCard = el('div', { className: 'card' }, [
        el('h2', { className: 'card-title', text: 'Admin Operators (RBAC)' }),
        el('p', { className: 'card-desc', text: 'Only Super Admin operators can view or modify operator accounts.' })
      ]);
    } else {
      var opUser = el('input', { type: 'text', placeholder: 'ops_reza', required: true });
      var opEmail = el('input', { type: 'email', placeholder: 'ops@persiaping.app' });
      var opRole = el('select', null, [
        el('option', { value: 'support', text: 'Support' }),
        el('option', { value: 'finance', text: 'Finance' }),
        el('option', { value: 'operations', text: 'Operations' }),
        el('option', { value: 'super_admin', text: 'Super Admin' })
      ]);
      var opPass = el('input', { type: 'password', placeholder: 'Min 10 characters', required: true });

      opCard = el('div', { className: 'card stack-md' }, [
        el('div', null, [
          el('h2', { className: 'card-title', text: 'Admin Operators (RBAC)' }),
          el('p', { className: 'card-desc', text: 'New operators must enroll TOTP 2FA on first sign-in before receiving a token' })
        ]),
        el('form', {
          className: 'inline-form-panel form-grid',
          onSubmit: async function (ev) {
            ev.preventDefault();
            try {
              var body = {
                username: opUser.value.trim(),
                role: opRole.value,
                password: opPass.value
              };
              if (opEmail.value.trim()) body.email = opEmail.value.trim();
              await api('/operators', { method: 'POST', body: body });
              showToast('Operator account created', 'ok');
              renderActiveTab();
            } catch (err) {
              showToast(err.message, 'err');
            }
          }
        }, [
          el('div', { className: 'field' }, [el('label', { text: 'Username' }), opUser]),
          el('div', { className: 'field' }, [el('label', { text: 'Email (optional)' }), opEmail]),
          el('div', { className: 'field' }, [el('label', { text: 'Role' }), opRole]),
          el('div', { className: 'field' }, [el('label', { text: 'Temporary Password' }), opPass]),
          el('button', { type: 'submit', className: 'btn btn-primary', text: '+ Add Operator' })
        ]),
        !operators || operators.length === 0
          ? emptyStateBox('No data yet')
          : el('div', { className: 'table-wrap' }, [
              el('table', { className: 'data-table' }, [
                el('thead', null, el('tr', null, [
                  el('th', { text: 'Operator' }),
                  el('th', { text: 'Role' }),
                  el('th', { text: '2FA' }),
                  el('th', { text: 'Status' }),
                  el('th', { className: 'align-right', text: 'Actions' })
                ])),
                el(
                  'tbody',
                  null,
                  operators.map(function (op) {
                    var isSelf = state.admin && op.id === state.admin.id;
                    return el('tr', null, [
                      el('td', null, [
                        el('div', { className: 'cell-primary', text: op.username + (isSelf ? ' (You)' : '') }),
                        el('div', { className: 'cell-sub', text: op.email || 'No email' })
                      ]),
                      el('td', null, badgeEl(formatRoleLabel(op.role), 'blue')),
                      el('td', null, badgeEl(op.totp_enabled ? 'Enrolled' : 'Pending 2FA', op.totp_enabled ? 'ok' : 'warn')),
                      el('td', null, badgeEl(op.is_active ? 'Active' : 'Disabled', op.is_active ? 'ok' : 'danger')),
                      el('td', null, el('div', { className: 'actions-cell' }, [
                        !isSelf
                          ? el('button', {
                              type: 'button',
                              className: op.is_active ? 'btn-link btn-link-danger' : 'btn-link',
                              text: op.is_active ? 'Disable' : 'Enable',
                              onClick: async function () {
                                try {
                                  await api('/operators/' + encodeURIComponent(op.id), {
                                    method: 'PATCH',
                                    body: { is_active: !op.is_active }
                                  });
                                  showToast('Updated operator ' + op.username, 'ok');
                                  renderActiveTab();
                                } catch (err) {
                                  showToast(err.message, 'err');
                                }
                              }
                            })
                          : el('span', { className: 'muted-sm', text: 'Active session' })
                      ]))
                    ]);
                  })
                )
              ])
            ])
      ]);
    }

    var piChk = el('input', { type: 'checkbox', checked: Boolean(policy.play_integrity_enforce), disabled: !isSuper });
    var dispChk = el('input', { type: 'checkbox', checked: Boolean(policy.block_disposable_emails), disabled: !isSuper });
    var ttlIn = el('input', { type: 'number', value: String(policy.admin_session_ttl_minutes || 30), min: '5', max: '240', disabled: !isSuper });
    var rateIn = el('input', { type: 'number', value: String(policy.rate_limit_login_per_5m || 10), min: '3', max: '100', disabled: !isSuper });
    var cidrsIn = el('input', { type: 'text', value: policy.allowed_admin_cidrs || '', placeholder: 'Optional comma-separated CIDRs (e.g. 203.0.113.0/24)', disabled: !isSuper });

    var policyCard = el('form', {
      className: 'card stack-md',
      onSubmit: async function (ev) {
        ev.preventDefault();
        try {
          await api('/settings/security', {
            method: 'PUT',
            body: {
              play_integrity_enforce: piChk.checked,
              admin_session_ttl_minutes: Number(ttlIn.value),
              rate_limit_login_per_5m: Number(rateIn.value),
              block_disposable_emails: dispChk.checked,
              allowed_admin_cidrs: cidrsIn.value.trim()
            }
          });
          showToast('Security policy saved', 'ok');
          renderActiveTab();
        } catch (err) {
          showToast(err.message, 'err');
        }
      }
    }, [
      el('div', null, [
        el('h2', { className: 'card-title', text: 'Security Policy & Rate Limits' }),
        el('p', { className: 'card-desc', text: 'Super Admin editable · Server enforces mandatory 2FA · Device slots are configured per Plan' })
      ]),
      el('div', { className: 'form-grid' }, [
        el('div', { className: 'field' }, [el('label', { text: 'Admin Session TTL (min)' }), ttlIn]),
        el('div', { className: 'field' }, [el('label', { text: 'Login Rate Limit / 5m' }), rateIn])
      ]),
      el('div', { className: 'field' }, [el('label', { text: 'Allowed Admin IP CIDRs (blank = any)' }), cidrsIn]),
      el('label', { className: 'checkbox-row' }, [piChk, el('span', { text: 'Enforce Android Play Integrity hardware attestation' })]),
      el('label', { className: 'checkbox-row' }, [dispChk, el('span', { text: 'Block disposable email domains on signup' })]),
      isSuper ? el('div', null, [el('button', { type: 'submit', className: 'btn btn-primary', text: 'Save Security Policy' })]) : null
    ]);

    var auditSearch = el('input', {
      type: 'text',
      className: 'search-input',
      placeholder: 'Filter audit actions...',
      value: state.auditQuery
    });
    auditSearch.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        state.auditQuery = auditSearch.value.trim();
        renderActiveTab();
      }
    });

    var auditCard = el('div', { className: 'card stack-md' }, [
      el('div', { className: 'row-between' }, [
        el('div', null, [
          el('h2', { className: 'card-title', text: 'Audit Log' }),
          el('p', { className: 'card-desc', text: 'Immutable administrative and lifecycle event trail' })
        ]),
        el('div', { className: 'toolbar-group' }, [
          auditSearch,
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            text: 'Filter',
            onClick: function () {
              state.auditQuery = auditSearch.value.trim();
              renderActiveTab();
            }
          })
        ])
      ]),
      logs.length === 0
        ? emptyStateBox('No data yet')
        : el('div', { className: 'table-wrap' }, [
            el('table', { className: 'data-table' }, [
              el('thead', null, el('tr', null, [
                el('th', { text: 'Time' }),
                el('th', { text: 'Actor' }),
                el('th', { text: 'Action' }),
                el('th', { text: 'Target' })
              ])),
              el(
                'tbody',
                null,
                logs.map(function (l) {
                  return el('tr', null, [
                    el('td', { className: 'mono', text: formatDateTime(l.created_at) }),
                    el('td', { className: 'mono', text: (l.actor_type || '-') + ':' + (l.actor_id || '-') }),
                    el('td', { className: 'cell-primary mono', text: l.action }),
                    el('td', { className: 'mono', text: (l.target_type || '-') + ' / ' + (l.target_id || '-') })
                  ]);
                })
              )
            ])
          ])
    ]);

    root.appendChild(roleBanner);
    root.appendChild(opCard);
    root.appendChild(policyCard);
    root.appendChild(auditCard);
  }

  /* -------------------- CSV Download Helper -------------------- */

  function downloadCsv(filename, csvText) {
    var blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('Exported ' + filename, 'ok');
  }

  /* -------------------- Bootstrap -------------------- */

  function init() {
    hydrateStaticIcons(document);

    var savedTheme = 'light';
    try {
      savedTheme = window.localStorage.getItem('pp_admin_theme') || 'light';
    } catch (_e) {
      savedTheme = 'light';
    }
    applyTheme(savedTheme);

    document.getElementById('loginForm').addEventListener('submit', handleLoginSubmit);
    document.getElementById('confirmTotpBtn').addEventListener('click', handleConfirmTotp);
    document.getElementById('copyTotpUriBtn').addEventListener('click', function () {
      var uri = document.getElementById('totpUri').textContent;
      if (uri && navigator.clipboard) {
        navigator.clipboard.writeText(uri).then(function () {
          showToast('2FA otpauth URI copied', 'ok');
        });
      }
    });

    document.getElementById('themeToggleBtn').addEventListener('click', toggleTheme);
    document.getElementById('loginThemeToggleBtn').addEventListener('click', toggleTheme);
    document.getElementById('refreshBtn').addEventListener('click', renderActiveTab);
    document.getElementById('logoutBtn').addEventListener('click', function () { logout(''); });
    document.getElementById('closeModalBtn').addEventListener('click', closeModal);
    document.getElementById('modalOverlay').addEventListener('click', function (ev) {
      if (ev.target === ev.currentTarget) closeModal();
    });

    document.getElementById('sidebarNav').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-tab]');
      if (!btn) return;
      switchTab(btn.getAttribute('data-tab'));
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') closeModal();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
