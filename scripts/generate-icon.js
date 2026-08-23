const fs = require('fs');
const path = require('path');

const iconDir = path.join(__dirname, '..', 'assets', 'icons');
if (!fs.existsSync(iconDir)) {
    fs.mkdirSync(iconDir, { recursive: true });
}

// A valid 1x1 PNG of a premium dark purple color (#1b1a30)
const base64Data = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8pqBQDwAG8gHzqGrcdQAAAABJRU5ErkJggg==';
const buffer = Buffer.from(base64Data, 'base64');
fs.writeFileSync(path.join(iconDir, 'icon-117.png'), buffer);
console.log('[IconGenerator] Icon generated at assets/icons/icon-117.png');
