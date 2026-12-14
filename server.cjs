const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;

// Security: the dev server only serves files inside the project root.
// Requests are resolved against ROOT and rejected when they escape it
// (path traversal, e.g. GET /../../../../etc/passwd).
const ROOT = path.resolve(__dirname);

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf'
};

const server = http.createServer((req, res) => {
    console.log(`[DEV SERVER] ${req.method} ${req.url}`);

    // Resolve the request target into an absolute path and contain it
    // inside the project root before touching the filesystem.
    const requestPath = req.url === '/'
        ? '/index.html'
        : req.url.split('?')[0];

    // Reject any request whose raw target carries '..' segments outright;
    // path.resolve would otherwise silently normalize them back inside ROOT.
    if (requestPath.split('/').includes('..')) {
        console.warn(`[DEV SERVER] 403 Forbidden (path traversal blocked): ${requestPath}`);
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
    }

    const normalized = path.posix.normalize(requestPath);
    const filePath = path.resolve(ROOT, '.' + normalized);

    if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
        console.warn(`[DEV SERVER] 403 Forbidden (path traversal blocked): ${requestPath}`);
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
    }

    const extname = path.extname(filePath).toLowerCase();
    let contentType = MIME_TYPES[extname] || 'application/octet-stream';

    fs.readFile(filePath, (err, content) => {
        if (err) {
            if (err.code === 'ENOENT') {
                console.warn(`[DEV SERVER] 404 Not Found: ${filePath}`);
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('File Not Found');
            } else {
                console.error(`[DEV SERVER] 500 Server Error: ${err.code}`);
                res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end(`Internal Server Error: ${err.code}`);
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content, 'utf-8');
        }
    });
});

// Security: bind to the loopback interface only. The dev server is meant for
// the developer's own machine; exposing it on all interfaces allowed any LAN
// peer (and any website via the browser) to read project files.
server.listen(PORT, '127.0.0.1', () => {
    console.log('\n==================================================');
    console.log(`  Xuper Samsung Dev Server running at:`);
    console.log(`  http://localhost:${PORT}`);
    console.log('==================================================\n');
});