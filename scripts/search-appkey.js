const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'dex_all_strings.txt');
if (!fs.existsSync(filePath)) {
    console.error('dex_all_strings.txt not found');
    process.exit(1);
}

const content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

const keywords = ['appkey', 'app_key', 'appKey'];
const results = [];

lines.forEach(line => {
    const trimmed = line.trim();
    const lower = trimmed.toLowerCase();
    
    keywords.forEach(k => {
        if (lower.includes(k.toLowerCase())) {
            results.push(trimmed);
        }
    });
});

console.log(`Found ${results.length} lines containing appkey:`);
Array.from(new Set(results)).sort().forEach(r => {
    console.log(`  ${r}`);
});
