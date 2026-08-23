const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'dex_all_strings.txt');
if (!fs.existsSync(filePath)) {
    console.error('dex_all_strings.txt not found');
    process.exit(1);
}

const content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

const keywords = ['Gzip', 'zmd', 'cc_info', 'aes', 'cipher', 'crypt', 'Base64', 'DES', 'encrypt', 'decrypt'];
const results = {};
keywords.forEach(k => results[k] = []);

lines.forEach(line => {
    const trimmed = line.trim();
    const lower = trimmed.toLowerCase();
    keywords.forEach(k => {
        if (lower.includes(k.toLowerCase())) {
            results[k].push(trimmed);
        }
    });
});

Object.keys(results).forEach(k => {
    const unique = Array.from(new Set(results[k])).sort();
    console.log(`\n--- Matches for "${k}" (Total: ${unique.length}) ---`);
    unique.slice(0, 30).forEach(match => {
        console.log(`  ${match}`);
    });
});
