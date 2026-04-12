document.addEventListener('DOMContentLoaded', () => {
    const API_BASE = window.location.origin + '/api';

    // UI Elements
    const views = {
        loading: document.getElementById('loading'),
        error: document.getElementById('error'),
        upload: document.getElementById('upload'),
        success: document.getElementById('success')
    };

    const fileInput = document.getElementById('file-input');
    const fileNameDisplay = document.getElementById('file-name');
    const submitBtn = document.getElementById('submit-btn');
    const uploadForm = document.getElementById('upload-form');
    const errorMessage = document.getElementById('error-message');
    const shopIdDisplay = document.getElementById('shop-id-display');
    const sessionDisp = document.getElementById('session-disp');
    const progressContainer = document.getElementById('progress-container');
    const progressBar = document.getElementById('progress');

    let currentSessionId = null;
    let currentShopId = null;

    // View Manager
    function showView(viewName) {
        Object.values(views).forEach(v => {
            v.classList.remove('active');
            v.classList.add('hidden');
        });
        views[viewName].classList.remove('hidden');
        views[viewName].classList.add('active');
    }

    // Initialize App via URL parameters
    async function init() {
        const urlParams = new URLSearchParams(window.location.search);
        const shopId = urlParams.get('shop');

        if (!shopId) {
            errorMessage.textContent = 'Invalid link. Missing Print Shop ID. Please scan the QR code again.';
            showView('error');
            return;
        }

        try {
            const res = await fetch(`${API_BASE}/session/init?shop=${encodeURIComponent(shopId)}`);
            if (!res.ok) throw new Error('Failed to initialize session');

            const data = await res.json();
            currentSessionId = data.session_id;
            currentShopId = data.shop_id;

            const shortCode = currentSessionId.split('-')[0].toUpperCase();

            // Show the real shop name, not the internal ID
            shopIdDisplay.textContent = data.shop_name || data.shop_id;
            sessionDisp.textContent = shortCode;
            showView('upload');

            // Connect to WebSocket to announce presence to the desktop app
            // Force websocket transport - required for Cloudflare tunnel connections
            const socketUrl = window.location.origin;
            const socket = io(socketUrl, { transports: ['websocket'] });
            socket.on('connect', () => {
                socket.emit('join_shop_client', { shopId: currentShopId, sessionId: currentSessionId });
            });

        } catch (err) {
            console.error(err);
            errorMessage.textContent = 'Unable to connect to the shop server. It may be offline.';
            showView('error');
        }
    }

    // Handle File Selection
    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            if (file.type !== 'application/pdf') {
                alert('Only PDF files are allowed!');
                fileInput.value = '';
                fileNameDisplay.textContent = 'No file chosen';
                submitBtn.classList.add('hidden');
                submitBtn.disabled = true;
                return;
            }
            if (file.size > 50 * 1024 * 1024) {
                alert('File is too large! Maximum size is 50MB.');
                fileInput.value = '';
                fileNameDisplay.textContent = 'No file chosen';
                submitBtn.classList.add('hidden');
                submitBtn.disabled = true;
                return;
            }

            fileNameDisplay.textContent = file.name;
            submitBtn.classList.remove('hidden');
            submitBtn.disabled = false;
        } else {
            fileNameDisplay.textContent = 'No file chosen';
            submitBtn.classList.add('hidden');
            submitBtn.disabled = true;
        }
    });

    // Handle Upload Form Submission
    uploadForm.addEventListener('submit', (e) => {
        e.preventDefault();

        const file = fileInput.files[0];
        if (!file || !currentSessionId || !currentShopId) return;

        // Prepare UI for uploading
        submitBtn.disabled = true;
        submitBtn.textContent = 'Uploading...';
        progressContainer.classList.remove('hidden');
        progressBar.style.width = '10%';

        const formData = new FormData();
        formData.append('document', file);
        formData.append('session_id', currentSessionId);
        formData.append('shop_id', currentShopId);

        // Normally we'd use XMLHttpRequest for actual progress events,
        // but for simplicity we'll simulate progress with fetch
        simulateProgress();

        fetch(`${API_BASE}/upload`, {
            method: 'POST',
            body: formData
        })
            .then(res => {
                if (!res.ok) throw new Error('Upload failed');
                return res.json();
            })
            .then(data => {
                progressBar.style.width = '100%';
                setTimeout(() => {
                    showView('success');
                }, 500);
            })
            .catch(err => {
                console.error(err);
                alert('Upload failed. Please try again.');
                submitBtn.disabled = false;
                submitBtn.textContent = 'Upload File';
                progressContainer.classList.add('hidden');
            });
    });

    function simulateProgress() {
        let p = 10;
        const interval = setInterval(() => {
            p += Math.random() * 15;
            if (p >= 90) clearInterval(interval);
            else progressBar.style.width = `${p}%`;
        }, 200);
    }

    // Start App
    init();
});
