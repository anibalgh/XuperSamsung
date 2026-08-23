const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'apk_files_list.txt');
if (!fs.existsSync(filePath)) {
    console.error('apk_files_list.txt not found');
    process.exit(1);
}

const content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

console.log(`Searching in ${lines.length} files...`);

const keywords = ['.xml', '.json', '.properties', 'network', 'config', 'assets/', 'classes', 'lib/'];
const results = {};
keywords.forEach(k => results[k] = []);

lines.forEach(line => {
    const lower = line.toLowerCase();
    keywords.forEach(k => {
        if (lower.includes(k)) {
            results[k].push(line.trim());
        }
    });
});

Object.keys(results).forEach(k => {
    console.log(`\n--- Keyword "${k}": Found ${results[k].length} files (showing first 15) ---`);
    results[k].slice(0, 15).forEach(f => console.log(`  ${f}`));
});
