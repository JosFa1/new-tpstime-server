const express = require("express");
const cors = require("cors");
const db = require("./db");

const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));

const app = express();
app.use(cors());
app.use(express.json());

// POST /schedule — add a class period
app.post("/schedule", (req, res) => {
    const { userId, period, subject } = req.body;
    db.run(
        `INSERT INTO schedules (user_id, period, subject)
        VALUES (?, ?, ?)`,
        [userId, period, subject],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID });
        }
    );
});

// GET /schedule/:userId — get that user's schedule
app.get("/schedule/:userId", (req, res) => {
    const { userId } = req.params;
    db.all(
        `SELECT * FROM schedules WHERE user_id = ? ORDER BY period ASC`,
        [userId],
        (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows);
        }
    );
});


// Cache for UTC time
let cachedTime = { utc_datetime: null, unixtime: null, last_updated: null };


// Try multiple time APIs for reliability
async function fetchReliableTime() {
    // List of time API endpoints and how to parse them
    const sources = [
        {
            url: "http://worldtimeapi.org/api/timezone/etc/UTC",
            parse: data => ({ utc_datetime: data.utc_datetime, unixtime: data.unixtime })
        },
        {
            url: "https://timeapi.io/api/Time/current/zone?timeZone=UTC",
            parse: data => ({ utc_datetime: data.dateTime, unixtime: Math.floor(new Date(data.dateTime).getTime() / 1000) })
        }
    ];
    for (const source of sources) {
        try {
            const response = await fetch(source.url);
            if (!response.ok) throw new Error(`Failed to fetch from ${source.url}`);
            const data = await response.json();
            const parsed = source.parse(data);
            if (parsed.utc_datetime && parsed.unixtime) {
                return parsed;
            }
        } catch (err) {
            console.warn(`Time API failed: ${source.url} - ${err.message}`);
        }
    }
    // All APIs failed
    return null;
}

async function updateTime() {
    const result = await fetchReliableTime();
    if (result) {
        cachedTime.utc_datetime = result.utc_datetime;
        cachedTime.unixtime = result.unixtime;
        cachedTime.last_updated = new Date().toISOString();
        console.log("Time updated:", cachedTime);
    } else {
        console.error("All time APIs failed, using system time fallback.");
        cachedTime.utc_datetime = null;
        cachedTime.unixtime = null;
        cachedTime.last_updated = null;
    }
}


// Function to schedule update on the hour
function scheduleHourlyUpdate() {
    const now = new Date();
    const msToNextHour = (60 - now.getMinutes()) * 60 * 1000 - now.getSeconds() * 1000 - now.getMilliseconds();
    setTimeout(() => {
        updateTime();
        setInterval(updateTime, 60 * 60 * 1000); // Every hour after first
    }, msToNextHour);
}

// Update time on startup and schedule next update on the hour
updateTime();
scheduleHourlyUpdate();

// GET /api/time — return cached UTC time
app.get("/api/time", (req, res) => {
    if (cachedTime.utc_datetime && cachedTime.unixtime) {
        // Normalize to UTC ISO format
        const utcDate = new Date(cachedTime.utc_datetime);
        res.json({
            serverTime: utcDate.toISOString(),
            unixtime: cachedTime.unixtime,
            last_updated: cachedTime.last_updated
        });
    } else {
        // Fallback to system time, always UTC
        const now = new Date();
        res.json({
            serverTime: now.toISOString(),
            unixtime: Math.floor(now.getTime() / 1000),
            last_updated: now.toISOString(),
            fallback: true
        });
        console.warn("Time API fallback: using system time");
    }
});


const server = app.listen(3001, () => {
    console.log("Server running on http://localhost:3001");
});

process.on('SIGTERM', () => {
    console.log('SIGTERM received, shutting down gracefully');
    server.close(() => {
        console.log('Process terminated');
    });
});

process.on('SIGINT', () => {
    console.log('SIGINT received, shutting down gracefully');
    server.close(() => {
        console.log('Process terminated');
    });
});

process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
    process.exit(1);
});