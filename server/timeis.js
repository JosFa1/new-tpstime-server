// Utility to fetch and parse time.is HTML
const https = require('https');
const { JSDOM } = require('jsdom');

function fetchTimeIs(callback) {
    https.get('https://time.is/', (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
            try {
                const dom = new JSDOM(data);
                // time.is puts the time in #clock0
                const timeStr = dom.window.document.querySelector('#clock0')?.textContent;
                if (!timeStr) return callback(new Error('Could not find time on time.is'));
                // Parse time string, e.g. "12:34:56"
                const [h, m, s] = timeStr.split(':').map(Number);
                const now = new Date();
                const timeIsDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, s);
                callback(null, timeIsDate);
            } catch (err) {
                callback(err);
            }
        });
    }).on('error', err => callback(err));
}

module.exports = { fetchTimeIs };
