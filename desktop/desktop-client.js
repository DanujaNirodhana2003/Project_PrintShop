const { io } = require("socket.io-client");
const axios = require("axios");

// In this simple command line desktop app, we use chalk for coloring logs
// Node version 18+ can use chalk v4
const chalk = require('chalk');

const API_BASE = "http://localhost:3000/api";
const SOCKET_BASE = "http://localhost:3000";
const SHOP_ID = process.argv[2] || "SHOP_123";

console.log(chalk.cyan(`\n=== Print Direct Desktop Terminal ===\n`));
console.log(`Connecting to server for Shop ID: ${chalk.bold(SHOP_ID)}...`);

const socket = io(SOCKET_BASE);

socket.on("connect", () => {
    console.log(chalk.green(`Connected to server! Socket ID: ${socket.id}`));
    // Authenticate / Join shop room
    socket.emit("join_shop", SHOP_ID);

    // Fetch initial uploads
    fetchInitialUploads();

    // Output QR scan URL
    console.log(`\n${chalk.yellow('>>>')} Scan QR Code URL: ${chalk.underline(`${SOCKET_BASE}/?shop=${SHOP_ID}`)} ${chalk.yellow('<<<')}\n`);
});

socket.on("disconnect", () => {
    console.log(chalk.red("Disconnected from server. Retrying..."));
});

// Real-time events
socket.on("new_upload", (fileData) => {
    console.log(chalk.bgGreen.white.bold("\n🔔 NEW DOCUMENT UPLOADED 🔔"));
    displayFile(fileData);

    // Simulate Automatic Printing Process
    console.log(chalk.dim(`[System] Automatically downloading and sending to printer...`));
    setTimeout(() => {
        updateStatus(fileData.id, 'Printing');

        setTimeout(() => {
            updateStatus(fileData.id, 'Done');
        }, 3000);

    }, 1500);
});

socket.on("status_updated", ({ id, status }) => {
    let color = chalk.white;
    if (status === 'Printing') color = chalk.yellow;
    if (status === 'Done') color = chalk.green;
    console.log(`[Update] Document ${id.substring(0, 8)}... status changed to: ${color.bold(status)}`);
});

function displayFile(file) {
    // Show short session ID
    const shortSession = file.session_id ? file.session_id.split('-')[0].toUpperCase() : 'N/A';

    console.log(chalk.white(`----------------------------------`));
    console.log(`Customer Session ID: ${chalk.magenta.bold(shortSession)}`);
    console.log(`File Name:           ${chalk.white.bold(file.file_name)}`);
    console.log(`Status:              ${chalk.yellow(file.status)}`);
    if (file.uploaded_at) console.log(`Uploaded At:         ${file.uploaded_at}`);
    console.log(chalk.white(`----------------------------------\n`));
}

async function fetchInitialUploads() {
    try {
        const res = await axios.get(`${API_BASE}/shop/${SHOP_ID}/uploads`);
        const uploads = res.data;
        console.log(`\nCurrent Dashboard: ${uploads.length} upload(s) found.`);
        uploads.forEach(displayFile);
    } catch (error) {
        console.error(chalk.red("Failed to fetch initial uploads"), error.message);
    }
}

async function updateStatus(uploadId, status) {
    try {
        await axios.patch(`${API_BASE}/upload/${uploadId}/status`, { status });
    } catch (error) {
        console.error(chalk.red(`Failed to update status for ${uploadId}`), error.message);
    }
}
