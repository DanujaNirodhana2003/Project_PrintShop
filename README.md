# 🖨️ Print Direct — Real-Time PDF Upload System for Print Shops

A full-stack desktop + web application that lets customers upload PDF files to a print shop wirelessly via QR code scan. Files appear instantly on the shop owner's desktop dashboard in real time.

---

## 📸 How It Works

1. The **shop owner** opens the Desktop Dashboard — it shows a QR code.
2. The **customer** scans the QR code with their phone. A mobile-friendly upload page opens.
3. The customer selects and uploads a PDF file.
4. The **dashboard instantly shows the new job** as a card — no refresh needed.
5. The shop owner can **open the PDF**, **change job status** (Waiting → Printing → Done), or **delete** the job (which also removes the file).

---

## 📂 Project Structure

```
Project_printout/
│
├── backend/          # Node.js server (API + WebSocket + File Storage)
│   ├── server.js
│   ├── package.json
│   └── uploads/      # Uploaded PDFs (auto-managed)
│
├── frontend/         # Customer mobile upload page
│   ├── index.html
│   ├── app.js
│   └── styles.css
│
├── desktop/          # Electron Desktop Dashboard for the shop owner
│   ├── main.js       # Electron entry point
│   ├── index.html
│   ├── app.js
│   ├── styles.css
│   └── package.json
│
├── start_printshop.bat  # One-click launcher (Windows)
└── README.md
```

---

## 🚀 How to Run

### Prerequisites
- [Node.js](https://nodejs.org/) (v18 or newer)
- npm (comes with Node.js)

### 1. Install Dependencies

Open a terminal and run:

```bash
# Install backend dependencies
cd backend
npm install

# Install desktop app dependencies
cd ../desktop
npm install
```

### 2. Start Everything (Easiest Way)

Double-click the **`start_printshop.bat`** file in the root folder.

This will automatically:
- Start the Node.js backend server
- Open the Print Direct Desktop Dashboard (Electron app)

---

### Manual Start (Alternative)

**Step 1 — Start the Backend Server**
```bash
cd backend
node server.js
```
> Server will run at `http://localhost:3000`

**Step 2 — Start the Desktop Dashboard**
```bash
cd desktop
npm start
```
> The Electron window will open automatically.

---

## 📱 Connecting a Phone (Same Wi-Fi)

1. Find your computer's local IP address (e.g. `192.168.1.181`).
2. In the Desktop Dashboard, click **"Change Server IP"** and enter your IP.
3. A new QR code will appear. Scan it with your phone.
4. Upload a PDF — it will appear on the Dashboard instantly!

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js, Express.js, Socket.io |
| Database | SQLite (via `better-sqlite3`) |
| File Uploads | Multer |
| Real-time | WebSockets (Socket.io) |
| Desktop App | Electron |
| Mobile Frontend | Vanilla HTML/CSS/JS |

---

## 🔒 Features

- ✅ Real-time job cards via WebSocket
- ✅ Connected customer tracking (right sidebar)
- ✅ Upload PDF validation (type + 50MB size limit)
- ✅ Open PDF in default viewer
- ✅ Delete job + auto-delete file from disk
- ✅ Auto-cleanup of files older than 24 hours
- ✅ Status tracking: Waiting → Printing → Done
