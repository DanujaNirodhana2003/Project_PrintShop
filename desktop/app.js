document.addEventListener('DOMContentLoaded', () => {
    // =============================================
    // CONFIGURATION
    // =============================================
    // Dashboard always connects to localhost (Electron + backend run on same machine)
    const BACKEND_URL = 'http://localhost:3000';
    const API_BASE = `${BACKEND_URL}/api`;
    const SOCKET_BASE = BACKEND_URL;
    const SHOP_ID = 'SHOP_123';

    // =============================================
    // UI ELEMENT REFERENCES
    // =============================================
    const statusBadge    = document.getElementById('connection-status');
    const jobsContainer  = document.getElementById('jobs-container');
    const template       = document.getElementById('job-card-template');
    const emptyState     = document.getElementById('empty-state');
    const statTotal      = document.getElementById('stat-total');
    const statWaiting    = document.getElementById('stat-waiting');
    const statClients    = document.getElementById('stat-clients');
    const qrContainer    = document.getElementById('qr-code');
    const qrUrlDisplay   = document.getElementById('qr-url-display');

    // State
    let jobs = [];

    // =============================================
    // THEME SYSTEM
    // =============================================
    const isLight = localStorage.getItem('printshop_theme') === 'light';
    if (isLight) document.body.classList.add('light-theme');

    const themeToggle = document.getElementById('theme-toggle');
    themeToggle.checked = isLight;
    themeToggle.addEventListener('change', () => {
        const light = themeToggle.checked;
        document.body.classList.toggle('light-theme', light);
        localStorage.setItem('printshop_theme', light ? 'light' : 'dark');
    });

    // =============================================
    // SHOP NAME
    // =============================================
    const shopNameDisplay = document.getElementById('shop-name-display');
    const shopNameLabel   = document.getElementById('sidebar-shop-id');

    function applyShopName(name) {
        shopNameDisplay.textContent = name;
        shopNameLabel.textContent = name;
        document.getElementById('settings-shop-name').value = name;
    }

    const savedName = localStorage.getItem('printshop_name') || 'My Print Shop';
    applyShopName(savedName);

    // Pencil icon opens rename modal
    document.getElementById('edit-name-btn').addEventListener('click', () => {
        openRenameModal();
    });

    // =============================================
    // RENAME MODAL
    // =============================================
    function openRenameModal() {
        const modal = document.getElementById('rename-modal');
        const input = document.getElementById('rename-input');
        input.value = shopNameDisplay.textContent;
        modal.classList.add('open');
        setTimeout(() => { input.focus(); input.select(); }, 80);
    }

    function saveRename() {
        const newName = document.getElementById('rename-input').value.trim();
        if (newName) {
            localStorage.setItem('printshop_name', newName);
            applyShopName(newName);
        }
        document.getElementById('rename-modal').classList.remove('open');
    }

    document.getElementById('rename-save').addEventListener('click', saveRename);
    document.getElementById('rename-cancel').addEventListener('click', () => {
        document.getElementById('rename-modal').classList.remove('open');
    });
    document.getElementById('rename-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveRename();
        if (e.key === 'Escape') document.getElementById('rename-modal').classList.remove('open');
    });

    // =============================================
    // SETTINGS PANEL
    // =============================================
    const settingsPanel   = document.getElementById('settings-panel');
    const settingsOverlay = document.getElementById('settings-overlay');

    function openSettings() {
        settingsPanel.classList.add('open');
        settingsOverlay.classList.add('open');
        document.getElementById('settings-shop-name').value = shopNameDisplay.textContent;
        const ip = localStorage.getItem('printshop_server_ip') || '';
        document.getElementById('settings-server-ip').value = ip === '192.168.1.181' ? '' : ip;
    }

    function closeSettings() {
        settingsPanel.classList.remove('open');
        settingsOverlay.classList.remove('open');
    }

    document.getElementById('settings-btn').addEventListener('click', openSettings);
    document.getElementById('settings-close').addEventListener('click', closeSettings);
    settingsOverlay.addEventListener('click', closeSettings);

    // Settings: Save shop name
    document.getElementById('settings-save-name').addEventListener('click', () => {
        const newName = document.getElementById('settings-shop-name').value.trim();
        if (newName) {
            localStorage.setItem('printshop_name', newName);
            applyShopName(newName);
        }
    });

    // Settings: Save server IP
    document.getElementById('settings-save-ip').addEventListener('click', () => {
        const ip = document.getElementById('settings-server-ip').value.trim();
        if (ip) {
            localStorage.setItem('printshop_server_ip', ip);
        } else {
            localStorage.removeItem('printshop_server_ip');
        }
        window.location.reload();
    });

    // Settings: New tunnel
    document.getElementById('settings-new-tunnel').addEventListener('click', async () => {
        const btn = document.getElementById('settings-new-tunnel');
        btn.textContent = '⏳ Generating...';
        btn.disabled = true;
        try {
            await fetch(`${BACKEND_URL}/api/restart-tunnel`, { method: 'POST' });
        } catch (e) { }
        setTimeout(() => {
            btn.textContent = '🔄 Generate New Tunnel URL';
            btn.disabled = false;
        }, 15000);
    });

    // =============================================
    // NEW TUNNEL BUTTON (topbar)
    // =============================================
    document.getElementById('refresh-btn').addEventListener('click', async () => {
        const btn = document.getElementById('refresh-btn');
        btn.disabled = true;
        btn.textContent = '⏳ New tunnel...';
        qrContainer.innerHTML = '<p style="color:var(--text-muted);font-size:0.8rem;text-align:center;padding:1rem;">Generating new link...</p>';
        qrUrlDisplay.textContent = 'Waiting for tunnel...';
        try {
            await fetch(`${BACKEND_URL}/api/restart-tunnel`, { method: 'POST' });
        } catch (e) { }
        setTimeout(() => { btn.disabled = false; btn.textContent = '🔄 New Tunnel'; }, 15000);
    });

    // =============================================
    // QR CODE
    // =============================================
    function generateQR(url) {
        qrContainer.innerHTML = '';
        qrUrlDisplay.textContent = url;
        new QRCode(qrContainer, {
            text: url,
            width: 170,
            height: 170,
            colorDark: '#000000',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.H
        });
    }

    // Show initial QR with localhost as placeholder until tunnel connects
    generateQR(`http://192.168.1.181:3000/?shop=${SHOP_ID}`);

    async function checkTunnelUrl() {
        try {
            const res = await fetch(`${BACKEND_URL}/api/tunnel-url`);
            const data = await res.json();
            if (data.url) {
                generateQR(`${data.url}/?shop=${SHOP_ID}`);
                return;
            }
        } catch (e) { }
        setTimeout(checkTunnelUrl, 3000);
    }
    checkTunnelUrl();

    // Download QR
    document.getElementById('download-qr-btn').addEventListener('click', () => {
        const qrImg = document.querySelector('#qr-code img');
        const qrCvs = document.querySelector('#qr-code canvas');
        const a = document.createElement('a');
        if (qrImg) { a.href = qrImg.src; }
        else if (qrCvs) { a.href = qrCvs.toDataURL('image/png'); }
        else { alert('QR code not ready yet.'); return; }
        a.download = 'printshop-qr.png';
        a.click();
    });

    // Copy URL
    document.getElementById('copy-url-btn').addEventListener('click', () => {
        const url = qrUrlDisplay.textContent;
        navigator.clipboard.writeText(url).then(() => {
            const btn = document.getElementById('copy-url-btn');
            const orig = btn.textContent;
            btn.textContent = '✅ Copied!';
            setTimeout(() => { btn.textContent = orig; }, 2000);
        }).catch(() => { prompt('Copy this URL:', url); });
    });

    // =============================================
    // DRAG-TO-RESIZE COLUMNS
    // =============================================
    function makeResizable(resizerId, targetId, side) {
        const resizer = document.getElementById(resizerId);
        const target  = document.getElementById(targetId);
        if (!resizer || !target) return;

        let startX, startWidth;

        resizer.addEventListener('mousedown', (e) => {
            startX = e.clientX;
            startWidth = target.offsetWidth;
            resizer.classList.add('dragging');
            document.body.style.userSelect = 'none';
            document.body.style.cursor = 'col-resize';

            function onMouseMove(e) {
                const dx = e.clientX - startX;
                const newWidth = side === 'left'
                    ? Math.max(200, Math.min(420, startWidth + dx))
                    : Math.max(200, Math.min(400, startWidth - dx));
                target.style.width = newWidth + 'px';
            }

            function onMouseUp() {
                resizer.classList.remove('dragging');
                document.body.style.userSelect = '';
                document.body.style.cursor = '';
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            }

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
    }

    makeResizable('resizer-left', 'left-sidebar', 'left');
    makeResizable('resizer-right', 'right-sidebar', 'right');

    // =============================================
    // WEBSOCKET
    // =============================================
    const socket = io(SOCKET_BASE, { transports: ['websocket'] });

    socket.on('connect', () => {
        statusBadge.textContent = 'Connected';
        statusBadge.className = 'badge connected';
        socket.emit('join_shop', SHOP_ID);
        fetchJobs();
    });

    socket.on('tunnel_url', ({ url }) => {
        generateQR(`${url}/?shop=${SHOP_ID}`);
    });

    socket.on('connect_error', () => {
        statusBadge.textContent = 'Disconnected';
        statusBadge.className = 'badge disconnected';
    });

    socket.on('disconnect', () => {
        statusBadge.textContent = 'Disconnected';
        statusBadge.className = 'badge disconnected';
    });

    socket.on('new_upload', (fileData) => {
        playNotification();
        jobs.unshift(fileData);
        renderJobs();
    });

    socket.on('status_updated', ({ id, status }) => {
        const job = jobs.find(j => j.id === id);
        if (job) { job.status = status; renderJobs(); }
    });

    socket.on('job_deleted', ({ id }) => {
        jobs = jobs.filter(j => j.id !== id);
        renderJobs();
    });

    const clientsContainer = document.getElementById('clients-container');
    const emptyClients     = document.getElementById('empty-clients');
    const clientTemplate   = document.getElementById('client-item-template');

    socket.on('active_clients_list', (sessions) => {
        const valid = sessions.filter(s => s);
        statClients.textContent = `${valid.length} Active`;
        clientsContainer.innerHTML = '';
        if (valid.length === 0) {
            clientsContainer.appendChild(emptyClients);
            emptyClients.style.display = 'block';
        } else {
            emptyClients.style.display = 'none';
            valid.forEach(session => {
                const clone = clientTemplate.content.cloneNode(true);
                clone.querySelector('.client-id').textContent = session.split('-')[0].toUpperCase();
                clientsContainer.appendChild(clone);
            });
        }
    });

    // =============================================
    // DATA & RENDERING
    // =============================================
    async function fetchJobs() {
        try {
            const res = await fetch(`${API_BASE}/shop/${SHOP_ID}/uploads`);
            jobs = await res.json();
            renderJobs();
        } catch (e) {
            console.error('Failed to fetch jobs:', e);
        }
    }

    async function updateJobStatus(id, status) {
        try {
            await fetch(`${API_BASE}/upload/${id}/status`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status })
            });
        } catch (e) {
            alert('Failed to update status.');
        }
    }

    async function deleteJob(id) {
        if (!confirm('Delete this job and its PDF permanently?')) return;
        try {
            const res = await fetch(`${API_BASE}/upload/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error();
        } catch {
            alert('Failed to delete job.');
        }
    }

    function renderJobs() {
        statTotal.textContent   = jobs.length;
        statWaiting.textContent = jobs.filter(j => j.status === 'Waiting').length;

        jobsContainer.innerHTML = '';

        if (jobs.length === 0) {
            jobsContainer.appendChild(emptyState);
            emptyState.style.display = 'flex';
            return;
        }

        jobs.forEach(job => {
            const clone = template.content.cloneNode(true);
            const card  = clone.querySelector('.job-card');

            card.dataset.id     = job.id;
            card.dataset.status = job.status;

            const shortSession = job.session_id ? job.session_id.split('-')[0].toUpperCase() : 'N/A';
            clone.querySelector('.session-id').textContent = shortSession;

            const t = new Date(job.uploaded_at);
            clone.querySelector('.time').textContent = t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            clone.querySelector('.file-name').textContent = job.file_name;
            clone.querySelector('.file-name').title = job.file_name;
            clone.querySelector('.status-badge').textContent = job.status;

            clone.querySelector('.btn-open-pdf').addEventListener('click', () => {
                window.open(`${API_BASE}/upload/${job.id}/download`, '_blank');
            });

            clone.querySelector('.btn-delete').addEventListener('click', () => {
                deleteJob(job.id);
            });

            const select = clone.querySelector('.status-select');
            select.value = job.status;
            select.addEventListener('change', (e) => updateJobStatus(job.id, e.target.value));

            jobsContainer.appendChild(clone);
        });
    }

    function playNotification() {
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            gain.gain.setValueAtTime(0.1, ctx.currentTime);
            osc.start();
            osc.stop(ctx.currentTime + 0.1);
        } catch (e) { }
    }
});
