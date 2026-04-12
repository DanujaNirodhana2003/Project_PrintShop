const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
    // Force WebSocket-only transport.
    // Cloudflare tunnels block HTTP long-polling (used by Socket.io by default),
    // so we skip polling entirely to ensure Cloudflare connections work.
    transports: ['websocket']
});

const PORT = process.env.PORT || 3000;
const UPLOADS_DIR = path.join(__dirname, 'uploads');

// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR);
}

// Middleware
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type']
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend'))); // Serve frontend only

// -------------------------------------------------------
// Auto-start Cloudflare Tunnel and capture its public URL
// -------------------------------------------------------
let tunnelUrl = null;
let cfProcess = null; // Keep a reference so we can kill and restart on demand

function startCloudflareTunnel(isManualRestart = false) {
    const cfPath = path.join(__dirname, '..', 'cloudflared.exe');
    if (!fs.existsSync(cfPath)) {
        console.log('[Cloudflare] cloudflared.exe not found. Skipping tunnel.');
        return;
    }

    // Kill existing process if running
    if (cfProcess) {
        cfProcess.removeAllListeners();
        cfProcess.kill('SIGKILL');
        cfProcess = null;
    }

    tunnelUrl = null;
    console.log('[Cloudflare] Starting new tunnel...');

    const { spawn } = require('child_process');
    cfProcess = spawn(cfPath, ['tunnel', '--url', 'http://localhost:3000'], {
        stdio: ['ignore', 'pipe', 'pipe']
    });

    const parseUrl = (data) => {
        const text = data.toString();
        const match = text.match(/https:\/\/[a-z0-9\-]+\.trycloudflare\.com/);
        if (match && !tunnelUrl) {
            tunnelUrl = match[0];
            console.log(`[Cloudflare] Tunnel ready: ${tunnelUrl}`);
            io.emit('tunnel_url', { url: tunnelUrl });
        }
    };

    cfProcess.stdout.on('data', parseUrl);
    cfProcess.stderr.on('data', parseUrl);

    cfProcess.on('close', (code) => {
        cfProcess = null;
        tunnelUrl = null;
        if (!isManualRestart) {
            console.log(`[Cloudflare] Tunnel exited (code ${code}). Auto-restarting in 5s...`);
            setTimeout(() => startCloudflareTunnel(), 5000);
        }
    });
}

// Start tunnel on server launch
startCloudflareTunnel();

// Secret token to protect internal-only API endpoints from public internet access.
// The Electron dashboard sends this token in its requests.
const INTERNAL_SECRET = 'printdirect-local-secret-2026';

function requireLocalSecret(req, res, next) {
    const token = req.headers['x-internal-token'];
    if (token !== INTERNAL_SECRET) {
        return res.status(403).json({ error: 'Forbidden' });
    }
    next();
}

// Get current tunnel URL (protected — only the local dashboard calls this)
app.get('/api/tunnel-url', requireLocalSecret, (req, res) => {
    res.json({ url: tunnelUrl });
});

// Restart tunnel on demand (protected — only the local dashboard calls this)
app.post('/api/restart-tunnel', requireLocalSecret, (req, res) => {
    console.log('[Cloudflare] Manual restart requested...');
    startCloudflareTunnel(true);
    res.json({ success: true, message: 'Tunnel restarting. New URL will appear in ~10 seconds.' });
});


// Database setup
const db = new sqlite3.Database('./printshop.db', (err) => {
    if (err) console.error('Database opening error: ', err);
});

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS shops (
        id TEXT PRIMARY KEY,
        name TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        shop_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS uploads (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        shop_id TEXT,
        file_name TEXT,
        file_path TEXT,
        status TEXT DEFAULT 'Waiting',
        uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // Create a demo shop for testing
    const demoShopId = 'SHOP_123';
    db.get('SELECT id FROM shops WHERE id = ?', [demoShopId], (err, row) => {
        if (!row) {
            db.run('INSERT INTO shops (id, name) VALUES (?, ?)', [demoShopId, 'Demo Print Shop']);
        }
    });
});

// Configure Multer for PDF uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + '-' + file.originalname);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') cb(null, true);
        else cb(new Error('Only PDF files are allowed!'), false);
    }
});

// --- API Endpoints ---

// 1. Initialize session from QR scan
app.get('/api/session/init', (req, res) => {
    const shopId = req.query.shop;
    if (!shopId) return res.status(400).json({ error: 'Shop ID required' });

    // Look up the real shop name from the database
    db.get('SELECT name FROM shops WHERE id = ?', [shopId], (err, shop) => {
        if (err || !shop) return res.status(404).json({ error: 'Shop not found' });

        const sessionId = uuidv4();
        db.run('INSERT INTO sessions (id, shop_id) VALUES (?, ?)', [sessionId, shopId], (err) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            res.json({
                session_id: sessionId,
                shop_id: shopId,
                shop_name: shop.name  // Return the real display name!
            });
        });
    });
});

// Update shop name (protected — only called from the local Electron dashboard)
app.patch('/api/shop/:shopId/name', requireLocalSecret, express.json(), (req, res) => {
    const { name } = req.body;
    const { shopId } = req.params;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });

    db.run('UPDATE shops SET name = ? WHERE id = ?', [name.trim(), shopId], function (err) {
        if (err) return res.status(500).json({ error: 'Database error' });
        if (this.changes === 0) return res.status(404).json({ error: 'Shop not found' });
        res.json({ success: true, name: name.trim() });
    });
});

// 2. Upload PDF
app.post('/api/upload', upload.single('document'), (req, res) => {
    const { session_id, shop_id } = req.body;
    const file = req.file;

    if (!session_id || !shop_id || !file) {
        if (file) fs.unlinkSync(file.path); // clean up
        return res.status(400).json({ error: 'Missing parameters or file' });
    }

    // Security: validate that shop_id actually exists in our database
    // This prevents uploads being sent to fake/invented shop IDs
    db.get('SELECT id FROM shops WHERE id = ?', [shop_id], (err, shop) => {
        if (err || !shop) {
            if (file) fs.unlinkSync(file.path); // clean up orphaned file
            return res.status(404).json({ error: 'Shop not found' });
        }

        const uploadId = uuidv4();
        const filePath = file.filename;

        db.run(`INSERT INTO uploads (id, session_id, shop_id, file_name, file_path) VALUES (?, ?, ?, ?, ?)`,
            [uploadId, session_id, shop_id, file.originalname, filePath],
            function (err) {
                if (err) return res.status(500).json({ error: 'Database error' });

                const fileData = { id: uploadId, session_id, shop_id, file_name: file.originalname, status: 'Waiting' };
                io.to(shop_id).emit('new_upload', fileData);
                res.json({ success: true, upload: fileData });
            }
        );
    });
});

// 3. Get shop uploads (for desktop app initial load)
app.get('/api/shop/:shopId/uploads', (req, res) => {
    db.all('SELECT * FROM uploads WHERE shop_id = ? ORDER BY uploaded_at DESC', [req.params.shopId], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        res.json(rows);
    });
});

// 4. Update status (Desktop app action)
app.patch('/api/upload/:uploadId/status', express.json(), (req, res) => {
    const { status } = req.body;
    const { uploadId } = req.params;

    if (!['Waiting', 'Printing', 'Done'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
    }

    db.run('UPDATE uploads SET status = ? WHERE id = ?', [status, uploadId], function (err) {
        if (err) return res.status(500).json({ error: 'Database error' });

        // Fetch the shop_id to broadcast the update
        db.get('SELECT shop_id FROM uploads WHERE id = ?', [uploadId], (err, row) => {
            if (row) {
                io.to(row.shop_id).emit('status_updated', { id: uploadId, status });
            }
        });

        res.json({ success: true });
    });
});

// 5. Delete upload (Desktop app action)
app.delete('/api/upload/:uploadId', (req, res) => {
    const { uploadId } = req.params;

    // First fetch the file path to delete it from disk
    db.get('SELECT file_path, shop_id FROM uploads WHERE id = ?', [uploadId], (err, row) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        if (!row) return res.status(404).json({ error: 'Upload not found' });

        const fullPath = path.join(__dirname, 'uploads', row.file_path);

        // Delete from DB
        db.run('DELETE FROM uploads WHERE id = ?', [uploadId], function (err) {
            if (err) return res.status(500).json({ error: 'Database error' });

            // Delete physical file
            fs.unlink(fullPath, (unlinkErr) => {
                if (unlinkErr && unlinkErr.code !== 'ENOENT') {
                    console.error('Failed to delete file:', unlinkErr);
                    // We still return success since the DB record is gone, but log the ghost file
                }
            });

            // Notify desktop app via WebSocket so other connected clients remove the card
            io.to(row.shop_id).emit('job_deleted', { id: uploadId });

            res.json({ success: true });
        });
    });
});

// Keep track of connected devices per shop
const activeConnections = {};

// 5. Download/View PDF
app.get('/api/upload/:uploadId/download', (req, res) => {
    const { uploadId } = req.params;
    db.get('SELECT file_path, file_name FROM uploads WHERE id = ?', [uploadId], (err, row) => {
        if (err || !row) return res.status(404).json({ error: 'File not found locally in DB' });

        // row.file_path actually contains the unique filename placed inside UPLOADS_DIR
        const filePath = path.resolve(UPLOADS_DIR, row.file_path);

        if (fs.existsSync(filePath)) {
            res.sendFile(filePath, {
                headers: {
                    'Content-Disposition': `inline; filename="${row.file_name}"`,
                    'Content-Type': 'application/pdf'
                }
            });
        } else {
            // Note: don't leak internal file paths in error messages
            res.status(404).json({ error: 'File not found on server. It may have been auto-cleaned.' });
        }
    });
});

// --- WebSockets ---
io.on('connection', (socket) => {
    console.log(`Client connected: ${socket.id}`);

    // Desktop app join
    socket.on('join_shop', (shopId) => {
        socket.join(shopId);
        // We can send the current list immediately to the newly connected desktop app
        if (activeConnections[shopId]) {
            const uniqueClients = Array.from(new Set(activeConnections[shopId].values()));
            socket.emit('active_clients_list', uniqueClients);
        }
        console.log(`Desktop Socket ${socket.id} joined room ${shopId}`);
    });

    // Mobile app join
    socket.on('join_shop_client', (data) => {
        const { shopId, sessionId } = data;
        socket.join(shopId);

        // Track the connection
        socket.shopId = shopId;
        socket.sessionId = sessionId;
        if (!activeConnections[shopId]) activeConnections[shopId] = new Map();
        activeConnections[shopId].set(socket.id, sessionId);

        console.log(`Mobile Socket ${socket.id} (Session: ${sessionId}) joined room ${shopId}`);

        // Broadcast updated list to the room
        const uniqueClients = Array.from(new Set(activeConnections[shopId].values()));
        io.to(shopId).emit('active_clients_list', uniqueClients);
    });

    socket.on('disconnect', () => {
        console.log(`Client disconnected: ${socket.id}`);

        const shopId = socket.shopId;
        if (shopId && socket.sessionId && activeConnections[shopId]) {
            activeConnections[shopId].delete(socket.id);
            const uniqueClients = Array.from(new Set(activeConnections[shopId].values()));
            io.to(shopId).emit('active_clients_list', uniqueClients);
        }
    });
});

// --- Auto Cleanup Task (Simulated Cron) ---
// Deletes files older than 24 hours every hour
setInterval(() => {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    db.all('SELECT * FROM uploads WHERE uploaded_at < ?', [oneDayAgo], (err, rows) => {
        if (!rows || rows.length === 0) return;

        rows.forEach(row => {
            const filepath = path.join(UPLOADS_DIR, row.file_path);
            if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
            db.run('DELETE FROM uploads WHERE id = ?', [row.id]);
        });
        console.log(`Cleaned up ${rows.length} old files.`);
    });
}, 60 * 60 * 1000);

server.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
});
