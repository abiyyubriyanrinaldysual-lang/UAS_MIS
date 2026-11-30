/* =============================================
   FRAME OF HOUSE — Staff & Owner Dashboard
   Backend API : http://localhost:5000
   localStorage: inventory & categories only
   SQLite (via API): queues & troubles
   ============================================= */

const API = 'http://localhost:5000/api';

/* ---- ACCOUNTS ---- */
const ACCOUNTS = [
    { username: 'owner',  password: 'owner123', role: 'owner', branch: null,              name: 'Owner' },
    { username: 'staff1', password: 'staff123', role: 'staff', branch: 'kopikudu',        name: 'Staff Kopikudu' },
    { username: 'staff2', password: 'staff123', role: 'staff', branch: 'kinisocialhouse', name: 'Staff Kinisocialhouse' },
];

/* ---- SESSION ---- */
let session      = null;
let activeBranch = null;

/* ---- API CACHE ---- */
let cachedQueues   = [];
let cachedTroubles = [];
let apiOnline      = false;

/* ---- POLLING ---- */
let pollingTimer = null;
const POLL_MS    = 8000;

/* =============================================
   LOCAL STORAGE — Inventory only
   ============================================= */
const KEY_CAT   = 'foh_categories';
const KEY_ITEMS = 'foh_items';

const LS = {
    get: (k, fb) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch { return fb; } },
    set: (k, v)  => localStorage.setItem(k, JSON.stringify(v)),
};

const getCategories  = ()  => LS.get(KEY_CAT, []);
const getItems       = ()  => LS.get(KEY_ITEMS, []);
const saveCategories = (d) => LS.set(KEY_CAT, d);
const saveItems      = (d) => LS.set(KEY_ITEMS, d);

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function seedDefaults() {
    if (getCategories().length === 0) {
        saveCategories([
            { id: uid(), name: 'Bahan Baku' },
            { id: uid(), name: 'Peralatan' },
            { id: uid(), name: 'Perlengkapan' },
        ]);
    }
    if (getItems().length === 0) {
        const cats = getCategories();
        saveItems([
            { id: uid(), name: 'Kopi Arabica',   qty: 10,  unit: 'kg',   categoryId: cats[0]?.id || '', branch: 'kopikudu' },
            { id: uid(), name: 'Susu UHT',       qty: 24,  unit: 'liter',categoryId: cats[0]?.id || '', branch: 'kopikudu' },
            { id: uid(), name: 'Gelas Plastik',  qty: 200, unit: 'pcs',  categoryId: cats[2]?.id || '', branch: 'kinisocialhouse' },
            { id: uid(), name: 'Mesin Espresso', qty: 1,   unit: 'unit', categoryId: cats[1]?.id || '', branch: 'kinisocialhouse' },
        ]);
    }
}

/* =============================================
   API HELPERS
   ============================================= */
async function apiFetch(path, options = {}) {
    const res = await fetch(`${API}${path}`, {
        headers: { 'Content-Type': 'application/json' },
        ...options,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${res.status}`);
    }
    return res.json();
}

async function checkApiHealth() {
    try {
        await apiFetch('/health');
        setApiStatus(true);
    } catch {
        setApiStatus(false);
    }
}

function setApiStatus(online) {
    apiOnline = online;
    const dot  = document.getElementById('topbarApiDot');
    const side = document.getElementById('sidebarApiStatus');
    if (dot) {
        dot.className = 'api-dot ' + (online ? 'ok' : 'err');
        dot.title     = online ? 'API online' : 'API offline — pastikan backend berjalan';
    }
    if (side) {
        side.textContent = online ? '● API online' : '● API offline';
        side.style.color = online ? 'rgba(74,222,128,0.85)' : 'rgba(248,113,113,0.85)';
    }
}

/* =============================================
   LOGIN
   ============================================= */
let currentRole = 'staff';

function switchRole(role) {
    currentRole = role;
    const isOwner = role === 'owner';
    document.getElementById('tabOwner').classList.toggle('active',  isOwner);
    document.getElementById('tabStaff').classList.toggle('active', !isOwner);
    document.getElementById('formTitle').innerHTML  = isOwner
        ? 'Login Owner <span class="role-badge badge-owner">Owner</span>'
        : 'Login Staff <span class="role-badge badge-staff">Staff</span>';
    document.getElementById('formSubtitle').textContent = isOwner
        ? 'Masuk ke akun owner Anda'
        : 'Masuk ke akun staff Anda';
    document.getElementById('btnLogin').textContent = isOwner ? 'Masuk sebagai Owner' : 'Masuk sebagai Staff';
    document.getElementById('loginError').style.display = 'none';
}

function handleLogin(e) {
    e.preventDefault();
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;
    const errEl    = document.getElementById('loginError');

    const account = ACCOUNTS.find(a =>
        a.username === username && a.password === password && a.role === currentRole
    );

    if (!account) {
        errEl.textContent    = 'Username, password, atau peran tidak sesuai.';
        errEl.style.display  = 'block';
        return;
    }

    session      = { ...account };
    activeBranch = account.role === 'owner' ? 'kopikudu' : account.branch;

    seedDefaults();
    initDashboard();
    document.getElementById('loginPage').style.display     = 'none';
    document.getElementById('dashboardPage').style.display = 'flex';
}

/* =============================================
   DASHBOARD INIT
   ============================================= */
function initDashboard() {
    document.getElementById('sidebarUser').innerHTML =
        `<strong>${session.name}</strong>${session.role === 'owner' ? 'Owner' : 'Staff'}`;
    document.getElementById('topbarUser').textContent = session.name;

    if (session.role === 'owner') {
        ['navOwnerLabel','navAnalytics','navBranchLabel','navKopikudu','navKini'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = id.includes('Label') ? 'block' : 'flex';
        });
        document.getElementById('filterBranchTable') && (document.getElementById('filterBranchTable').style.display = 'block');
    }

    updateBranchUI();
    checkApiHealth();
    startPolling();
    showPage('queue');
}

function updateBranchUI() {
    const label = activeBranch === 'kopikudu' ? '☕ Kopikudu' : '🏡 Kinisocialhouse';
    document.getElementById('topbarBranch').textContent = label;

    const invDesc = document.getElementById('inventoryBranchLabel');
    if (invDesc) invDesc.textContent = session.role === 'owner'
        ? `Melihat: ${activeBranch === 'kopikudu' ? 'Kopikudu' : 'Kinisocialhouse'} — ganti cabang dari sidebar`
        : `Cabang: ${activeBranch === 'kopikudu' ? 'Kopikudu' : 'Kinisocialhouse'}`;

    const qDesc = document.getElementById('queuePageDesc');
    if (qDesc) qDesc.textContent = session.role === 'owner'
        ? 'Data antrian dari semua cabang — SQLite via API'
        : `Cabang ${activeBranch === 'kopikudu' ? 'Kopikudu' : 'Kinisocialhouse'} — SQLite via API`;

    document.getElementById('navKopikudu')?.classList.toggle('active', activeBranch === 'kopikudu');
    document.getElementById('navKini')?.classList.toggle('active',     activeBranch === 'kinisocialhouse');
}

function switchBranch(branch) {
    if (session.role !== 'owner') return;
    activeBranch = branch;
    updateBranchUI();
    renderInventory();
    renderInvStats();
    renderQueueTable();
    renderQueueStats();
}

/* =============================================
   POLLING
   ============================================= */
function startPolling() {
    fetchQueues();
    pollingTimer = setInterval(fetchQueues, POLL_MS);
}

function stopPolling() {
    if (pollingTimer) { clearInterval(pollingTimer); pollingTimer = null; }
}

/* =============================================
   PAGE NAVIGATION
   ============================================= */
function showPage(page) {
    const pages = ['queue', 'inventory', 'categories', 'analytics'];
    pages.forEach(p => {
        const el = document.getElementById('page' + p.charAt(0).toUpperCase() + p.slice(1));
        if (el) el.style.display = p === page ? 'block' : 'none';
    });

    const navMap = { queue: 'navQueue', inventory: 'navInventory', categories: 'navCategories', analytics: 'navAnalytics' };
    Object.entries(navMap).forEach(([k, id]) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('active', k === page);
    });

    const titles = { queue: 'Monitor Antrian', inventory: 'Inventaris', categories: 'Kelola Kategori', analytics: 'Trouble Analytics' };
    document.getElementById('topbarTitle').textContent = titles[page] || '';

    if (page === 'queue')      { renderQueueStats(); renderQueueTable(); }
    if (page === 'inventory')  { renderInvStats(); renderInventory(); }
    if (page === 'categories') { renderCategories(); }
    if (page === 'analytics')  { initAnalyticsPage(); }

    document.getElementById('sidebar').classList.remove('open');
}

/* =============================================
   QUEUE — FETCH FROM API
   ============================================= */
async function fetchQueues() {
    const loadEl = document.getElementById('queueLoading');
    const errBanner = document.getElementById('queueErrorBanner');

    try {
        const [qRes, tRes] = await Promise.all([
            apiFetch('/queues?limit=500'),
            apiFetch('/troubles'),
        ]);

        cachedQueues   = qRes.queues   || [];
        cachedTroubles = tRes.troubles || [];

        if (loadEl) loadEl.style.display = 'none';
        if (errBanner) errBanner.style.display = 'none';

        setApiStatus(true);

        const syncEl = document.getElementById('lastSync');
        if (syncEl) syncEl.textContent = 'Terakhir sync: ' + new Date().toLocaleTimeString('id-ID');

        renderQueueStats();
        renderQueueTable();

    } catch (err) {
        setApiStatus(false);
        if (loadEl) loadEl.style.display = 'none';
        if (errBanner) {
            errBanner.textContent = `⚠️ Tidak dapat terhubung ke API backend (localhost:5000). Pastikan backend berjalan. Error: ${err.message}`;
            errBanner.style.display = 'block';
        }
    }
}

/* =============================================
   QUEUE STATS
   ============================================= */
function renderQueueStats() {
    const grid = document.getElementById('queueStatsGrid');
    if (!grid) return;

    const today = new Date().toISOString().slice(0, 10);
    let qs = cachedQueues;

    // Staff sees only their branch
    if (session.role === 'staff') qs = qs.filter(q => q.branch === session.branch);

    const todayQs = qs.filter(q => q.queue_date === today);

    const kopi  = todayQs.filter(q => q.branch === 'kopikudu').length;
    const kini  = todayQs.filter(q => q.branch === 'kinisocialhouse').length;
    const wait  = todayQs.filter(q => q.status === 'waiting').length;
    const serv  = todayQs.filter(q => q.status === 'serving').length;
    const comp  = todayQs.filter(q => q.status === 'completed').length;
    const canc  = todayQs.filter(q => q.status === 'cancelled').length;

    const qIds  = todayQs.map(q => q.id);
    const tbl   = cachedTroubles.filter(t => qIds.includes(t.queue_id));
    const troubledIds = [...new Set(tbl.map(t => t.queue_id))].length;

    const cards = [
        { label: 'Total Hari Ini',   value: todayQs.length, sub: 'semua cabang', cls: '' },
        { label: 'Kopikudu',         value: kopi, sub: 'hari ini',              cls: 'warning' },
        { label: 'Kinisocialhouse',  value: kini, sub: 'hari ini',              cls: 'success' },
        { label: 'Waiting',          value: wait, sub: 'menunggu',              cls: '' },
        { label: 'Serving',          value: serv, sub: 'dilayani',              cls: 'info' },
        { label: 'Completed',        value: comp, sub: 'selesai',               cls: 'success' },
        { label: 'Cancelled',        value: canc, sub: 'dibatalkan',            cls: '' },
        { label: 'Ada Trouble',      value: troubledIds, sub: 'customer hari ini', cls: 'danger' },
    ];

    // Owner only: show all; Staff: hide cross-branch breakdown
    const shown = session.role === 'staff'
        ? cards.filter(c => !['Kopikudu','Kinisocialhouse'].includes(c.label))
        : cards;

    grid.innerHTML = shown.map(c => `
        <div class="stat-card ${c.cls}">
            <div class="stat-label">${c.label}</div>
            <div class="stat-value">${c.value}</div>
            <div class="stat-sub">${c.sub}</div>
        </div>
    `).join('');
}

/* =============================================
   QUEUE TABLE — RENDER
   ============================================= */
function renderQueueTable() {
    const tbody   = document.getElementById('queueBody');
    const emptyEl = document.getElementById('queueEmpty');
    if (!tbody) return;

    const search  = (document.getElementById('qSearchInput')?.value || '').toLowerCase();
    const dateFil = document.getElementById('qFilterDate')?.value || '';
    const brFil   = document.getElementById('qFilterBranch')?.value || '';
    const stFil   = document.getElementById('qFilterStatus')?.value || '';

    // Build trouble map: queue_id → troubles[]
    const troubleMap = {};
    cachedTroubles.forEach(t => {
        if (!troubleMap[t.queue_id]) troubleMap[t.queue_id] = [];
        troubleMap[t.queue_id].push(t);
    });

    let rows = [...cachedQueues];

    // Branch restriction for staff
    if (session.role === 'staff') rows = rows.filter(q => q.branch === session.branch);

    // Filters
    if (brFil)   rows = rows.filter(q => q.branch === brFil);
    if (dateFil) rows = rows.filter(q => q.queue_date === dateFil);
    if (stFil)   rows = rows.filter(q => q.status === stFil);
    if (search)  rows = rows.filter(q =>
        q.name.toLowerCase().includes(search) ||
        q.queue_number.toLowerCase().includes(search)
    );

    // Sort: newest first
    rows.sort((a, b) => (b.id - a.id));

    if (rows.length === 0) {
        tbody.innerHTML = '';
        emptyEl.style.display = 'block';
        return;
    }
    emptyEl.style.display = 'none';

    tbody.innerHTML = rows.map(q => {
        const troubles    = troubleMap[q.id] || [];
        const hasTrouble  = troubles.length > 0;
        const rowClass    = hasTrouble ? 'trouble-row' : '';

        const branchLabel  = q.branch === 'kopikudu' ? 'Kopikudu' : 'Kinisocialhouse';
        const registeredAt = q.registered_at ? q.registered_at.replace('T', ' ').slice(0, 16) : '—';
        const timeOnly     = q.registered_at ? q.registered_at.slice(11, 16) : '—';

        const troubleIndicator = hasTrouble
            ? `<span class="trouble-pill">⚠️ Trouble${troubles.length > 1 ? ` (${troubles.length})` : ''}</span>`
            : `<span class="no-trouble">—</span>`;

        return `
        <tr class="${rowClass}">
            <td><strong>${escHtml(q.queue_number)}</strong></td>
            <td>${escHtml(q.name)}</td>
            <td style="font-size:12px;color:var(--muted);">${escHtml(q.email)}</td>
            <td><span class="branch-pill ${q.branch}">${branchLabel}</span></td>
            <td style="font-size:12px;">${q.queue_date}</td>
            <td style="font-size:12px;">${timeOnly}</td>
            <td><span class="status-pill ${q.status}">${q.status.charAt(0).toUpperCase() + q.status.slice(1)}</span></td>
            <td>${troubleIndicator}</td>
            <td>
                <div class="action-cell">
                    <button class="btn-icon btn-status" onclick="openStatusModal(${q.id})">📋 Status</button>
                    <button class="btn-icon btn-trouble" onclick="openTroubleModal(${q.id})">⚠️ Trouble</button>
                    ${hasTrouble ? `<button class="btn-icon btn-view" onclick="openTroubleDetail(${q.id})">🔍 Detail</button>` : ''}
                </div>
            </td>
        </tr>`;
    }).join('');
}

/* =============================================
   STATUS MODAL
   ============================================= */
let pendingStatusQueueId = null;

function openStatusModal(queueId) {
    const q = cachedQueues.find(x => x.id === queueId);
    if (!q) return;
    pendingStatusQueueId = queueId;

    document.getElementById('statusModalInfo').innerHTML = `
        <strong>${escHtml(q.queue_number)}</strong> — ${escHtml(q.name)}<br>
        Cabang: ${q.branch === 'kopikudu' ? 'Kopikudu' : 'Kinisocialhouse'}<br>
        Status saat ini: <strong>${q.status}</strong>
    `;
    document.getElementById('statusSelect').value = q.status;
    document.getElementById('statusError').style.display = 'none';
    document.getElementById('statusModalOverlay').classList.add('open');
}

function closeStatusModal() {
    document.getElementById('statusModalOverlay').classList.remove('open');
    pendingStatusQueueId = null;
}

async function executeStatusChange() {
    if (!pendingStatusQueueId) return;
    const status   = document.getElementById('statusSelect').value;
    const btn      = document.getElementById('confirmStatusBtn');
    const errEl    = document.getElementById('statusError');

    btn.textContent = 'Menyimpan...';
    btn.disabled    = true;

    try {
        await apiFetch(`/queues/${pendingStatusQueueId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
        });

        // Update local cache immediately
        const idx = cachedQueues.findIndex(q => q.id === pendingStatusQueueId);
        if (idx !== -1) cachedQueues[idx].status = status;

        closeStatusModal();
        renderQueueStats();
        renderQueueTable();

    } catch (err) {
        errEl.textContent   = `Gagal menyimpan: ${err.message}`;
        errEl.style.display = 'block';
    } finally {
        btn.textContent = 'Simpan';
        btn.disabled    = false;
    }
}

/* =============================================
   TROUBLE MODAL — REPORT
   ============================================= */
let pendingTroubleQueueId = null;

function openTroubleModal(queueId) {
    const q = cachedQueues.find(x => x.id === queueId);
    if (!q) return;
    pendingTroubleQueueId = queueId;

    document.getElementById('troubleCustomerInfo').innerHTML = `
        <strong>Antrian:</strong> ${escHtml(q.queue_number)}<br>
        <strong>Customer:</strong> ${escHtml(q.name)}<br>
        <strong>Cabang:</strong> ${q.branch === 'kopikudu' ? 'Kopikudu' : 'Kinisocialhouse'}<br>
        <strong>Waktu lapor:</strong> ${new Date().toLocaleString('id-ID')}
    `;
    document.getElementById('troubleCategory').value = '';
    document.getElementById('troubleDesc').value     = '';
    document.getElementById('troubleError').style.display = 'none';
    document.getElementById('troubleModalOverlay').classList.add('open');
}

function closeTroubleModal() {
    document.getElementById('troubleModalOverlay').classList.remove('open');
    pendingTroubleQueueId = null;
}

async function submitTrouble() {
    if (!pendingTroubleQueueId) return;
    const category    = document.getElementById('troubleCategory').value;
    const description = document.getElementById('troubleDesc').value.trim();
    const errEl       = document.getElementById('troubleError');
    const btn         = document.getElementById('confirmTroubleBtn');

    if (!category)    { errEl.textContent = 'Pilih kategori trouble.';        errEl.style.display = 'block'; return; }
    if (!description) { errEl.textContent = 'Deskripsi wajib diisi.';         errEl.style.display = 'block'; return; }

    btn.textContent = 'Menyimpan...';
    btn.disabled    = true;

    try {
        const res = await apiFetch('/troubles', {
            method: 'POST',
            body: JSON.stringify({
                queue_id:    pendingTroubleQueueId,
                category,
                description,
                reporter:    session.name,
            }),
        });

        // Update local cache
        cachedTroubles.unshift(res.trouble);

        closeTroubleModal();
        renderQueueStats();
        renderQueueTable();

    } catch (err) {
        errEl.textContent   = `Gagal menyimpan: ${err.message}`;
        errEl.style.display = 'block';
    } finally {
        btn.textContent = 'Laporkan Trouble';
        btn.disabled    = false;
    }
}

/* =============================================
   TROUBLE DETAIL MODAL
   ============================================= */
function openTroubleDetail(queueId) {
    const q        = cachedQueues.find(x => x.id === queueId);
    const troubles = cachedTroubles.filter(t => t.queue_id === queueId);
    const bodyEl   = document.getElementById('troubleDetailBody');

    if (!q || troubles.length === 0) {
        bodyEl.innerHTML = '<p>Tidak ada data trouble untuk customer ini.</p>';
        document.getElementById('troubleDetailOverlay').classList.add('open');
        return;
    }

    const header = `
        <div class="modal-info-box" style="margin-bottom:16px;">
            <strong>${escHtml(q.queue_number)}</strong> — ${escHtml(q.name)}<br>
            Cabang: ${q.branch === 'kopikudu' ? 'Kopikudu' : 'Kinisocialhouse'} &nbsp;|&nbsp;
            Status: <strong>${q.status}</strong><br>
            Total laporan trouble: <strong>${troubles.length}</strong>
        </div>
    `;

    const list = troubles.map(t => `
        <div class="trouble-history-item">
            <div class="trouble-history-header">
                <span class="trouble-cat-badge">${escHtml(t.category)}</span>
                <span class="trouble-time">${t.reported_at.replace('T', ' ').slice(0, 16)}</span>
            </div>
            <div class="trouble-desc">${escHtml(t.description)}</div>
            ${t.reporter ? `<div class="trouble-reporter">Pelapor: ${escHtml(t.reporter)}</div>` : ''}
        </div>
    `).join('');

    bodyEl.innerHTML = header + list;
    document.getElementById('troubleDetailOverlay').classList.add('open');
}

function closeTroubleDetail() {
    document.getElementById('troubleDetailOverlay').classList.remove('open');
}

/* =============================================
   ANALYTICS PAGE (Owner only)
   ============================================= */
function initAnalyticsPage() {
    if (session.role !== 'owner') return;

    const today   = new Date().toISOString().slice(0, 10);
    const fromEl  = document.getElementById('analyticsFrom');
    const toEl    = document.getElementById('analyticsTo');
    if (fromEl && !fromEl.value) fromEl.value = today;
    if (toEl   && !toEl.value)   toEl.value   = today;

    fetchAnalytics();
}

async function fetchAnalytics() {
    if (session.role !== 'owner') return;

    const from    = document.getElementById('analyticsFrom')?.value || new Date().toISOString().slice(0, 10);
    const to      = document.getElementById('analyticsTo')?.value   || from;
    const errBanner = document.getElementById('analyticsErrorBanner');
    const statsGrid = document.getElementById('analyticsStatsGrid');
    const grid      = document.getElementById('analyticsGrid');

    try {
        const data = await apiFetch(`/troubles/stats?from=${from}&to=${to}`);

        if (errBanner) errBanner.style.display = 'none';
        renderAnalyticsStats(data, statsGrid);
        renderAnalyticsCharts(data, grid, from, to);

    } catch (err) {
        if (errBanner) {
            errBanner.textContent   = `⚠️ Gagal mengambil data analitik: ${err.message}`;
            errBanner.style.display = 'block';
        }
    }
}

function renderAnalyticsStats(data, grid) {
    if (!grid) return;

    const total = data.total || 0;
    const kopi  = data.by_branch?.kopikudu        || 0;
    const kini  = data.by_branch?.kinisocialhouse  || 0;

    grid.innerHTML = [
        { label: 'Total Trouble', value: total, sub: 'dalam rentang tanggal', cls: 'danger' },
        { label: 'Kopikudu',      value: kopi,  sub: 'trouble cabang',        cls: 'warning' },
        { label: 'Kinisocialhouse', value: kini, sub: 'trouble cabang',       cls: 'success' },
    ].map(c => `
        <div class="stat-card ${c.cls}">
            <div class="stat-label">${c.label}</div>
            <div class="stat-value">${c.value}</div>
            <div class="stat-sub">${c.sub}</div>
        </div>
    `).join('');
}

function renderAnalyticsCharts(data, grid, from, to) {
    if (!grid) return;
    if (!data.total) {
        grid.innerHTML = `
            <div class="analytics-card" style="grid-column:1/-1;">
                <div class="analytics-empty">
                    Tidak ada data trouble pada rentang ${from} s/d ${to}.<br>
                    Data akan muncul setelah trouble dilaporkan.
                </div>
            </div>`;
        return;
    }

    const maxCat  = Math.max(...Object.values(data.by_category || {}), 1);
    const maxBr   = Math.max(...Object.values(data.by_branch   || {}), 1);
    const maxDate = Math.max(...Object.values(data.by_date     || {}), 1);
    const maxHour = Math.max(...Object.values(data.by_hour     || {}), 1);

    const categoryCard = buildBarCard('Trouble per Kategori', data.by_category || {}, maxCat,
        { 'Printer': '🖨️', 'Kamera': '📷', 'Kertas': '📄', 'Tinta': '🖊️', 'Software/System': '💻', 'Lainnya': '⚙️' });

    const branchCard = buildBarCard('Trouble per Cabang', {
        'Kopikudu':        data.by_branch?.kopikudu        || 0,
        'Kinisocialhouse': data.by_branch?.kinisocialhouse  || 0,
    }, maxBr);

    const dateCard = buildBarCard('Trouble per Hari', data.by_date || {}, maxDate);

    const hourCard = buildBarCard('Distribusi per Jam',
        Object.fromEntries(Object.entries(data.by_hour || {}).map(([h, v]) => [`${h}:00`, v])),
        maxHour
    );

    // Pattern insight
    let insight = '';
    const catEntries = Object.entries(data.by_category || {}).sort((a, b) => b[1] - a[1]);
    if (catEntries.length > 0) {
        const top = catEntries[0];
        insight = `
            <div class="analytics-insight">
                <strong>Kategori paling sering:</strong> ${top[0]} (${top[1]} kali).<br>
                ${catEntries.length > 1 ? `Kategori lain: ${catEntries.slice(1).map(e => `${e[0]} (${e[1]})`).join(', ')}.` : ''}
                ${data.total >= 3 ? `<br>Total ${data.total} trouble dalam rentang ini. Periksa apakah ada pola berulang.` : ''}
            </div>
        `;
    }

    grid.innerHTML = categoryCard + branchCard + dateCard + hourCard + (insight ? `
        <div class="analytics-card" style="grid-column:1/-1;">${insight}</div>
    ` : '');
}

function buildBarCard(title, dataObj, maxVal, icons = {}) {
    const entries = Object.entries(dataObj).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) {
        return `<div class="analytics-card">
            <div class="analytics-card-title">${title}</div>
            <div class="analytics-empty">Belum ada data</div>
        </div>`;
    }

    const rows = entries.map(([k, v]) => {
        const pct = maxVal > 0 ? Math.round((v / maxVal) * 100) : 0;
        const icon = icons[k] || '';
        return `
            <div class="analytics-row">
                <span class="analytics-label">${icon ? icon + ' ' : ''}${escHtml(k)}</span>
                <div class="analytics-bar-wrap">
                    <div class="analytics-bar" style="width:${pct}%"></div>
                </div>
                <span class="analytics-count">${v}</span>
            </div>
        `;
    }).join('');

    return `<div class="analytics-card">
        <div class="analytics-card-title">${title}</div>
        ${rows}
    </div>`;
}

/* =============================================
   INVENTORY (localStorage)
   ============================================= */
function getItemsForBranch() {
    const items = getItems();
    if (session.role === 'owner') return items;
    return items.filter(i => i.branch === session.branch);
}

function renderInvStats() {
    const grid = document.getElementById('invStatsGrid');
    if (!grid) return;

    const items    = getItemsForBranch();
    const cats     = getCategories();
    const totalQty = items.reduce((s, i) => s + Number(i.qty), 0);
    const catCount = [...new Set(items.map(i => i.categoryId))].length;

    grid.innerHTML = [
        { label: 'Total Item',  value: items.length, sub: 'jenis item',           cls: '' },
        { label: 'Total Stok',  value: totalQty,     sub: 'seluruh satuan',        cls: '' },
        { label: 'Kategori',    value: catCount,      sub: `dari ${cats.length} kat`, cls: '' },
    ].map(c => `
        <div class="stat-card ${c.cls}">
            <div class="stat-label">${c.label}</div>
            <div class="stat-value">${c.value}</div>
            <div class="stat-sub">${c.sub}</div>
        </div>
    `).join('');
}

function renderInventory() {
    const search    = (document.getElementById('searchInput')?.value || '').toLowerCase();
    const catFilter = document.getElementById('filterCategory')?.value  || '';
    const brFilter  = document.getElementById('filterBranchTable')?.value || '';

    const categories = getCategories();
    const catMap     = Object.fromEntries(categories.map(c => [c.id, c.name]));

    // Repopulate category filter
    const catSel    = document.getElementById('filterCategory');
    const prevCatVal = catSel?.value;
    if (catSel) {
        catSel.innerHTML = '<option value="">Semua Kategori</option>' +
            categories.map(c => `<option value="${c.id}" ${c.id === prevCatVal ? 'selected':''}>${escHtml(c.name)}</option>`).join('');
    }

    let items = getItemsForBranch();
    if (search)    items = items.filter(i => i.name.toLowerCase().includes(search));
    if (catFilter) items = items.filter(i => i.categoryId === catFilter);
    if (brFilter && session.role === 'owner') items = items.filter(i => i.branch === brFilter);

    const tbody   = document.getElementById('inventoryBody');
    const emptyEl = document.getElementById('tableEmpty');
    if (!tbody) return;

    if (items.length === 0) {
        tbody.innerHTML   = '';
        emptyEl.style.display = 'block';
        return;
    }
    emptyEl.style.display = 'none';

    tbody.innerHTML = items.map((item, idx) => {
        const catName    = catMap[item.categoryId] || '—';
        const brLabel    = item.branch === 'kopikudu' ? 'Kopikudu' : 'Kinisocialhouse';
        const canEdit    = session.role === 'owner' || item.branch === session.branch;
        return `
        <tr>
            <td>${idx + 1}</td>
            <td><strong>${escHtml(item.name)}</strong></td>
            <td><span class="cat-pill">${escHtml(catName)}</span></td>
            <td><span class="qty-badge">${item.qty}</span></td>
            <td>${escHtml(item.unit)}</td>
            <td><span class="branch-pill ${item.branch}">${brLabel}</span></td>
            <td>
                <div class="action-cell">
                    ${canEdit ? `<button class="btn-icon btn-edit" onclick="openItemModal('${item.id}')">✏️ Edit</button>` : ''}
                    ${canEdit ? `<button class="btn-icon btn-del"  onclick="confirmDelete('item','${item.id}')">🗑️</button>` : ''}
                </div>
            </td>
        </tr>`;
    }).join('');
}

/* =============================================
   ITEM MODAL
   ============================================= */
function openItemModal(id = null) {
    const categories = getCategories();
    const catSel     = document.getElementById('itemCategory');
    catSel.innerHTML = '<option value="">Pilih kategori...</option>' +
        categories.map(c => `<option value="${c.id}">${escHtml(c.name)}</option>`).join('');

    if (id) {
        const item = getItems().find(i => i.id === id);
        if (!item) return;
        document.getElementById('itemModalTitle').textContent = 'Edit Item';
        document.getElementById('itemId').value       = item.id;
        document.getElementById('itemName').value     = item.name;
        document.getElementById('itemQty').value      = item.qty;
        document.getElementById('itemUnit').value     = item.unit;
        document.getElementById('itemCategory').value = item.categoryId;
        document.getElementById('itemBranch').value   = item.branch;
    } else {
        document.getElementById('itemModalTitle').textContent = 'Tambah Item';
        document.getElementById('itemId').value       = '';
        document.getElementById('itemName').value     = '';
        document.getElementById('itemQty').value      = '';
        document.getElementById('itemUnit').value     = '';
        document.getElementById('itemCategory').value = '';
        document.getElementById('itemBranch').value   = activeBranch;
    }

    document.getElementById('itemBranchGroup').style.display = session.role === 'owner' ? 'block' : 'none';
    document.getElementById('itemModalOverlay').classList.add('open');
    document.getElementById('itemName').focus();
}

function closeItemModal() { document.getElementById('itemModalOverlay').classList.remove('open'); }

function saveItem() {
    const id     = document.getElementById('itemId').value;
    const name   = document.getElementById('itemName').value.trim();
    const qty    = parseInt(document.getElementById('itemQty').value);
    const unit   = document.getElementById('itemUnit').value.trim();
    const catId  = document.getElementById('itemCategory').value;
    const branch = session.role === 'owner' ? document.getElementById('itemBranch').value : session.branch;

    if (!name)      return alert('Nama item wajib diisi.');
    if (isNaN(qty)) return alert('Jumlah harus berupa angka.');
    if (!catId)     return alert('Pilih kategori terlebih dahulu.');

    let items = getItems();
    if (id) {
        items = items.map(i => i.id === id ? { ...i, name, qty, unit, categoryId: catId, branch } : i);
    } else {
        items.push({ id: uid(), name, qty, unit, categoryId: catId, branch });
    }

    saveItems(items);
    closeItemModal();
    renderInvStats();
    renderInventory();
}

/* =============================================
   CATEGORIES
   ============================================= */
function renderCategories() {
    const categories = getCategories();
    const items      = getItems();
    const tbody      = document.getElementById('categoryBody');
    const emptyEl    = document.getElementById('catEmpty');
    if (!tbody) return;

    if (categories.length === 0) {
        tbody.innerHTML       = '';
        emptyEl.style.display = 'block';
        return;
    }
    emptyEl.style.display = 'none';

    tbody.innerHTML = categories.map((cat, idx) => {
        const count = items.filter(i => i.categoryId === cat.id).length;
        return `
        <tr>
            <td>${idx + 1}</td>
            <td><strong>${escHtml(cat.name)}</strong></td>
            <td><span class="qty-badge">${count}</span></td>
            <td>
                <div class="action-cell">
                    <button class="btn-icon btn-edit" onclick="openCategoryModal('${cat.id}')">✏️ Edit</button>
                    <button class="btn-icon btn-del"  onclick="confirmDelete('category','${cat.id}')">🗑️</button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

function openCategoryModal(id = null) {
    if (id) {
        const cat = getCategories().find(c => c.id === id);
        if (!cat) return;
        document.getElementById('catModalTitle').textContent = 'Edit Kategori';
        document.getElementById('catId').value   = cat.id;
        document.getElementById('catName').value = cat.name;
    } else {
        document.getElementById('catModalTitle').textContent = 'Tambah Kategori';
        document.getElementById('catId').value   = '';
        document.getElementById('catName').value = '';
    }
    document.getElementById('catModalOverlay').classList.add('open');
    document.getElementById('catName').focus();
}

function closeCategoryModal() { document.getElementById('catModalOverlay').classList.remove('open'); }

function saveCategory() {
    const id   = document.getElementById('catId').value;
    const name = document.getElementById('catName').value.trim();
    if (!name) return alert('Nama kategori wajib diisi.');

    let cats = getCategories();
    if (id) {
        cats = cats.map(c => c.id === id ? { ...c, name } : c);
    } else {
        if (cats.some(c => c.name.toLowerCase() === name.toLowerCase()))
            return alert('Kategori dengan nama ini sudah ada.');
        cats.push({ id: uid(), name });
    }

    saveCategories(cats);
    closeCategoryModal();
    renderCategories();
}

/* =============================================
   DELETE (inventory)
   ============================================= */
let pendingDelete = null;

function confirmDelete(type, id) {
    pendingDelete = { type, id };
    document.getElementById('deleteMsg').textContent = type === 'item'
        ? 'Yakin ingin menghapus item ini dari inventaris?'
        : 'Yakin ingin menghapus kategori ini?';
    document.getElementById('confirmDeleteBtn').onclick = executeDelete;
    document.getElementById('deleteModalOverlay').classList.add('open');
}

function closeDeleteModal() {
    document.getElementById('deleteModalOverlay').classList.remove('open');
    pendingDelete = null;
}

function executeDelete() {
    if (!pendingDelete) return;
    const { type, id } = pendingDelete;
    if (type === 'item')     { saveItems(getItems().filter(i => i.id !== id)); renderInvStats(); renderInventory(); }
    if (type === 'category') { saveCategories(getCategories().filter(c => c.id !== id)); renderCategories(); }
    closeDeleteModal();
}

/* =============================================
   LOGOUT
   ============================================= */
function handleLogout() {
    stopPolling();
    session = null; activeBranch = null; currentRole = 'staff';
    cachedQueues = []; cachedTroubles = [];

    document.getElementById('dashboardPage').style.display = 'none';
    document.getElementById('loginPage').style.display     = 'flex';
    document.getElementById('username').value = '';
    document.getElementById('password').value = '';
    switchRole('staff');
}

/* =============================================
   SIDEBAR TOGGLE
   ============================================= */
function toggleSidebar() { document.getElementById('sidebar').classList.toggle('open'); }

/* =============================================
   UTILITY
   ============================================= */
function escHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/* Set today's date on queue date filter on load */
document.addEventListener('DOMContentLoaded', () => {
    const dateEl = document.getElementById('qFilterDate');
    if (dateEl) dateEl.value = new Date().toISOString().slice(0, 10);
});
