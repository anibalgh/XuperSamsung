const fs = require('fs');
const path = require('path');
const { getAppVersion } = require('./read-version.cjs');

// Single source of truth for the version: config/app.config.js.
const WGT_PATH = path.join(__dirname, '..', `XuperSamsung-${getAppVersion()}.wgt`);

console.log('==================================================');
console.log('  Xuper Samsung WGT Structural Validator');
console.log('==================================================');

if (!fs.existsSync(WGT_PATH)) {
    console.error(`FAIL: WGT file not found at: ${WGT_PATH}`);
    console.error('Please run "npm run build:tizen" with Tizen Studio CLI installed to generate it.');
    process.exit(1);
}

if (path.extname(WGT_PATH).toLowerCase() !== '.wgt') {
    console.error(`FAIL: File does not have .wgt extension: ${WGT_PATH}`);
    process.exit(1);
}

try {
    const buffer = fs.readFileSync(WGT_PATH);
    
    // Verify ZIP signature PK\x03\x04
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4B || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
        console.error('FAIL: File is not a valid ZIP archive (invalid header signature).');
        process.exit(1);
    }

    // Parse file list from Central Directory (PK\x01\x02)
    const files = [];
    let offset = 0;
    while (offset < buffer.length - 46) {
        if (buffer[offset] === 0x50 && buffer[offset+1] === 0x4B && buffer[offset+2] === 0x01 && buffer[offset+3] === 0x02) {
            const fileNameLength = buffer.readUInt16LE(offset + 28);
            const extraFieldLength = buffer.readUInt16LE(offset + 30);
            const fileCommentLength = buffer.readUInt16LE(offset + 32);
            const fileName = buffer.toString('utf8', offset + 46, offset + 46 + fileNameLength);
            files.push(fileName);
            offset += 46 + fileNameLength + extraFieldLength + fileCommentLength;
        } else {
            offset++;
        }
    }

    if (files.length === 0) {
        console.error('FAIL: No file entries found inside the archive (empty ZIP).');
        process.exit(1);
    }

    console.log(`[Validator] Parsed ${files.length} entries from the package.`);

    // Validation flags
    let hasConfigXml = false;
    let hasIndexHtml = false;
    let hasJs = false;
    let hasCss = false;
    let hasAssets = false;
    let hasNodeModules = false;
    let hasCertificates = false;
    let hasSecrets = false;
    let hasAntigravityFiles = false;

    const certificatesExtensions = ['.p12', '.pem', '.key', '.der', '.pfx', '.crt'];
    const antigravityKeywords = ['task.md', 'walkthrough.md', 'implementation_plan.md', '.gemini', 'brain/', 'logs/'];

    files.forEach(file => {
        const normFile = file.replace(/\\/g, '/'); // Normalize path separators

        if (normFile === 'config.xml') hasConfigXml = true;
        if (normFile === 'index.html') hasIndexHtml = true;
        if (normFile.startsWith('src/') && normFile.endsWith('.js')) hasJs = true;
        if (normFile.startsWith('css/') && normFile.endsWith('.css')) hasCss = true;
        if (normFile.startsWith('assets/')) hasAssets = true;

        // Forbidden checks
        if (normFile.includes('node_modules/')) hasNodeModules = true;

        const ext = path.extname(normFile).toLowerCase();
        if (certificatesExtensions.includes(ext) || normFile.includes('certificate')) hasCertificates = true;

        if (normFile.includes('.env') || normFile.includes('secret') || normFile.includes('private')) hasSecrets = true;

        antigravityKeywords.forEach(keyword => {
            if (normFile.includes(keyword)) hasAntigravityFiles = true;
        });
    });

    const errors = [];
    if (!hasConfigXml) errors.push("Missing 'config.xml' at the root.");
    if (!hasIndexHtml) errors.push("Missing 'index.html' at the root.");
    if (!hasJs) errors.push("No JS files found inside 'src/' directory.");
    if (!hasCss) errors.push("No CSS files found inside 'css/' directory.");
    if (!hasAssets) errors.push("Missing 'assets/' folder/icon.");
    
    if (hasNodeModules) errors.push("Contains forbidden 'node_modules/' directory.");
    if (hasCertificates) errors.push("Contains forbidden private certificate files.");
    if (hasSecrets) errors.push("Contains forbidden environment/secrets files.");
    if (hasAntigravityFiles) errors.push("Contains internal Antigravity agents files (tasks, walkthroughs, plans).");

    if (errors.length > 0) {
        console.log('\n=======================================');
        console.log('XUPER WGT STRUCTURAL VALIDATION: FAIL');
        console.log('=======================================');
        errors.forEach(err => console.error(`- ${err}`));
        process.exit(1);
    } else {
        console.log('\n=======================================');
        console.log('XUPER WGT STRUCTURAL VALIDATION: PASS');
        console.log('=======================================');
        console.log('All files are correctly packaged.');
        console.log('No secrets, node_modules or certificates detected.');
        process.exit(0);
    }

} catch (e) {
    console.error('FAIL: Exception raised during validation process:', e.message);
    process.exit(1);
}
