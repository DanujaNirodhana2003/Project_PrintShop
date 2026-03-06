document.addEventListener('DOMContentLoaded', () => {
    // Auto-detect the local IP address for the backend server
    // First check localStorage in case the user manually set it.
    let serverIp = localStorage.getItem('printshop_server_ip');

    // If not set, we'll try to find the actual local network IP (e.g., 192.168.1.x)
    // We do this by checking if the user explicitly changed it. If not, we set a default.
    if (!serverIp || serverIp === 'localhost') {
        serverIp = '192.168.1.181'; // This is your current Wi-Fi IP. We'll set it as default so the phone works!
        localStorage.setItem('printshop_server_ip', serverIp);
    }

    // Build the correct base URL depending on whether serverIp is a local IP or a cloud tunnel domain
    // - Local IP (192.168.x.x): http://192.168.1.181:3000
    // - Cloudflare tunnel (abc.trycloudflare.com): https://abc.trycloudflare.com
    function buildBaseUrl(ip) {
        if (ip.includes('.') && !ip.match(/^\d+\.\d+\.\d+\.\d+$/)) {
            // It's a domain name (not a raw IP), use https:// with no port
            return `https://${ip}`;
        }
        // It's a local IP address, use http:// with port 3000
        return `http://${ip}:3000`;
    }

    let SOCKET_BASE = buildBaseUrl(serverIp);
    let API_BASE = `${SOCKET_BASE}/api`;
    const SHOP_ID = 'SHOP_123';

    // UI Elements
    const statusBadge = document.getElementById('connection-status');
    const jobsContainer = document.getElementById('jobs-container');
    const template = document.getElementById('job-card-template');
    const emptyState = document.getElementById('empty-state');
    const statTotal = document.getElementById('stat-total');
    const statWaiting = document.getElementById('stat-waiting');
    const statClients = document.getElementById('stat-clients'); // New Element
    const qrCanvas = document.getElementById('qr-code');
    const qrUrlDisplay = document.getElementById('qr-url-display');

    // State
    let jobs = [];

    // Setup Server Change Button
    document.getElementById('change-server-btn').addEventListener('click', () => {
        const newIp = prompt('Enter the IP address OR Cloudflare domain:\n- Local Wi-Fi: 192.168.1.181\n- Cloudflare: abc.trycloudflare.com', serverIp);
        if (newIp && newIp !== serverIp) {
            localStorage.setItem('printshop_server_ip', newIp);
            window.location.reload();
        }
    });

    // --- Shop Name Customization ---
    const shopNameDisplay = document.getElementById('shop-name-display');
    const shopNameLabel = document.getElementById('sidebar-shop-id');
    let savedShopName = localStorage.getItem('printshop_name') || 'My Print Shop';
    shopNameDisplay.textContent = savedShopName;
    shopNameLabel.textContent = savedShopName;

    document.getElementById('edit-name-btn').addEventListener('click', () => {
        const modal = document.getElementById('rename-modal');
        const input = document.getElementById('rename-input');
        input.value = shopNameDisplay.textContent;
        modal.style.display = 'flex';
        // Small delay so Electron renders the modal before focusing
        setTimeout(() => {
            input.focus();
            input.select();
        }, 80);
    });

    function saveRename() {
        const input = document.getElementById('rename-input');
        const newName = input.value.trim();
        if (newName) {
            localStorage.setItem('printshop_name', newName);
            shopNameDisplay.textContent = newName;
            shopNameLabel.textContent = newName;
        }
        document.getElementById('rename-modal').style.display = 'none';
    }

    document.getElementById('rename-save').addEventListener('click', saveRename);
    document.getElementById('rename-cancel').addEventListener('click', () => {
        document.getElementById('rename-modal').style.display = 'none';
    });
    document.getElementById('rename-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveRename();
        if (e.key === 'Escape') document.getElementById('rename-modal').style.display = 'none';
    });

    // --- Download QR Code ---
    document.getElementById('download-qr-btn').addEventListener('click', () => {
        const qrImg = document.querySelector('#qr-code img');
        const qrCvs = document.querySelector('#qr-code canvas');
        if (qrImg) {
            const a = document.createElement('a');
            a.href = qrImg.src;
            a.download = 'printshop-qr.png';
            a.click();
        } else if (qrCvs) {
            const a = document.createElement('a');
            a.href = qrCvs.toDataURL('image/png');
            a.download = 'printshop-qr.png';
            a.click();
        } else {
            alert('QR code not ready yet. Please wait a moment and try again.');
        }
    });

    // --- Copy URL to Clipboard ---
    document.getElementById('copy-url-btn').addEventListener('click', () => {
        const url = document.getElementById('qr-url-display').textContent;
        navigator.clipboard.writeText(url).then(() => {
            const btn = document.getElementById('copy-url-btn');
            const original = btn.textContent;
            btn.textContent = '✅ Copied!';
            setTimeout(() => { btn.textContent = original; }, 2000);
        }).catch(() => {
            prompt('Copy this URL:', url);
        });
    });

    // --- QR Code Generation ---

    // qrContainer is the div that holds the QR code image
    const qrContainer = document.getElementById('qr-code');

    function generateQR(url) {
        // Clear old QR code before generating a new one
        qrContainer.innerHTML = '';
        qrUrlDisplay.textContent = url;
        new QRCode(qrContainer, {
            text: url,
            width: 180,
            height: 180,
            colorDark: "#000000",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.H
        });
    }

    // Initially generate QR with the local IP (Wi-Fi fallback)
    const localUploadUrl = `${buildBaseUrl(serverIp)}/?shop=${SHOP_ID}`;
    generateQR(localUploadUrl);

    // Poll backend for Cloudflare tunnel URL (it may take a few seconds to start)
    async function checkTunnelUrl() {
        try {
            const res = await fetch(`http://localhost:3000/api/tunnel-url`);
            const data = await res.json();
            if (data.url) {
                const tunnelUploadUrl = `${data.url}/?shop=${SHOP_ID}`;
                generateQR(tunnelUploadUrl);
                console.log('[Tunnel] QR updated to:', tunnelUploadUrl);
                return; // Stop polling - we have our URL
            }
        } catch (e) { /* server not ready yet */ }
        // Retry every 3 seconds until we get the URL
        setTimeout(checkTunnelUrl, 3000);
    }
    checkTunnelUrl();

    // Connect WebSocket
    // Force websocket transport only - Cloudflare tunnels block HTTP long-polling
    const socket = io(SOCKET_BASE, { transports: ['websocket'] });

    socket.on("connect", () => {
        statusBadge.textContent = "Connected";
        statusBadge.className = "badge connected";
        socket.emit("join_shop", SHOP_ID);
        fetchJobs();
    });

    // When the backend detects the Cloudflare tunnel URL, update the QR code immediately
    socket.on("tunnel_url", ({ url }) => {
        const tunnelUploadUrl = `${url}/?shop=${SHOP_ID}`;
        generateQR(tunnelUploadUrl);
        console.log('[Tunnel] QR updated via socket to:', tunnelUploadUrl);
    });

    socket.on("connect_error", () => {
        statusBadge.textContent = "Disconnected";
        statusBadge.className = "badge disconnected";
    });

    socket.on("job_deleted", ({ id }) => {
        jobs = jobs.filter(j => j.id !== id);
        renderJobs();
    });

    socket.on("disconnect", () => {
        statusBadge.textContent = "Disconnected";
        statusBadge.className = "badge disconnected";
    });

    // Handle Real-time Events
    socket.on("new_upload", (fileData) => {
        // Play notification sound
        playNotification();

        // Add to state and re-render
        jobs.unshift(fileData);
        renderJobs();
    });

    socket.on("status_updated", ({ id, status }) => {
        const job = jobs.find(j => j.id === id);
        if (job) {
            job.status = status;
            renderJobs();
        }
    });


    const clientsContainer = document.getElementById('clients-container');
    const emptyClients = document.getElementById('empty-clients');
    const clientTemplate = document.getElementById('client-item-template');

    socket.on('active_clients_list', (sessions) => {
        // sessions is an array of session IDs (some could be undefined if it's the desktop client itself)
        // Filter out any undefined or null session IDs
        const validSessions = sessions.filter(s => s);

        statClients.textContent = `${validSessions.length} Active`;

        if (clientsContainer) {
            clientsContainer.innerHTML = '';
            if (validSessions.length === 0) {
                clientsContainer.appendChild(emptyClients);
                emptyClients.style.display = 'block';
            } else {
                emptyClients.style.display = 'none';
                validSessions.forEach(session => {
                    const clone = clientTemplate.content.cloneNode(true);
                    const shortSession = session.split('-')[0].toUpperCase();
                    clone.querySelector('.client-id').textContent = shortSession;
                    clientsContainer.appendChild(clone);
                });
            }
        }
    });

    async function fetchJobs() {
        try {
            const res = await fetch(`${API_BASE}/shop/${SHOP_ID}/uploads`);
            if (!res.ok) throw new Error('Network response was not ok');
            jobs = await res.json();
            renderJobs();
        } catch (error) {
            console.error("Failed to fetch initial uploads:", error);
            // If failed to fetch, and we are using localhost, perhaps we should prompt the user
            if (jobs.length === 0) {
                // Silently fail, just show empty state
            }
        }
    }

    async function updateJobStatus(uploadId, newStatus) {
        try {
            await fetch(`${API_BASE}/upload/${uploadId}/status`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: newStatus })
            });
            // State will be updated by socket event broadcasted back to us
        } catch (error) {
            console.error("Failed to update status:", error);
            alert("Failed to update status on server.");
        }
    }

    async function deleteJob(id) {
        if (!confirm('Are you sure you want to delete this job and its file permanently?')) return;

        try {
            const res = await fetch(`${API_BASE}/upload/${id}`, {
                method: 'DELETE'
            });
            if (!res.ok) throw new Error('Failed to delete job');
        } catch (err) {
            console.error(err);
            alert("Failed to delete job on server.");
        }
    }

    function renderJobs() {
        // Update stats
        statTotal.textContent = jobs.length;
        statWaiting.textContent = jobs.filter(j => j.status === 'Waiting').length;

        jobsContainer.innerHTML = '';

        if (jobs.length === 0) {
            jobsContainer.appendChild(emptyState);
            emptyState.style.display = 'flex';
            return;
        }

        jobs.forEach(job => {
            const clone = template.content.cloneNode(true);
            const card = clone.querySelector('.job-card');

            card.dataset.id = job.id;
            card.dataset.status = job.status;

            // Session ID format
            const shortSession = job.session_id ? job.session_id.split('-')[0].toUpperCase() : 'N/A';
            clone.querySelector('.session-id').textContent = shortSession;

            // Time format
            const timeObj = new Date(job.uploaded_at);
            clone.querySelector('.time').textContent = timeObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            // File
            clone.querySelector('.file-name').textContent = job.file_name;
            clone.querySelector('.file-name').title = job.file_name;

            // Status
            clone.querySelector('.status-badge').textContent = job.status;

            // Open PDF Button
            const openBtn = clone.querySelector('.btn-open-pdf');
            openBtn.addEventListener('click', () => {
                window.open(`${API_BASE}/upload/${job.id}/download`, '_blank');
            });

            // Delete Button
            const deleteBtn = clone.querySelector('.btn-delete');
            deleteBtn.addEventListener('click', () => {
                deleteJob(job.id);
            });

            // Select dropdown
            const select = clone.querySelector('.status-select');
            select.value = job.status;
            select.addEventListener('change', (e) => {
                updateJobStatus(job.id, e.target.value);
            });

            jobsContainer.appendChild(clone);
        });
    }

    function playNotification() {
        // A simple beep using Web Audio API
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gainNode = ctx.createGain();

            osc.connect(gainNode);
            gainNode.connect(ctx.destination);

            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime); // A5
            gainNode.gain.setValueAtTime(0.1, ctx.currentTime);

            osc.start();
            osc.stop(ctx.currentTime + 0.1);
        } catch (e) {
            console.log("Audio not supported");
        }
    }
});
