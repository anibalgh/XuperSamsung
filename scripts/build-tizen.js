const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { getAppVersion } = require('./read-version.cjs');

console.log('==================================================');
console.log('  Xuper Samsung Tizen Web Build System');
console.log('==================================================');

const PROJECT_ROOT = path.join(__dirname, '..');
const BUILD_DIR = path.join(PROJECT_ROOT, '.buildResult');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
// Single source of truth: config/app.config.js (APP_CONFIG.version).
const APP_VERSION = getAppVersion();
const WGT_FILENAME = `XuperSamsung-${APP_VERSION}.wgt`;

// 1. Validate Source Files
console.log('[Build] Phase 1: Validating source files...');
const requiredFiles = ['config.xml', 'index.html', 'package.json', 'config/app.config.js', 'config/portal.config.js'];
for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(PROJECT_ROOT, file))) {
        console.error(`[Build] ERROR: Required file is missing: ${file}`);
        process.exit(1);
    }
}
console.log('[Build] Validation successful.');

// 2. Prepare files (Recursive copy)
console.log('[Build] Phase 2: Preparing clean build directory...');
if (fs.existsSync(BUILD_DIR)) {
    fs.rmSync(BUILD_DIR, { recursive: true, force: true });
}
fs.mkdirSync(BUILD_DIR, { recursive: true });

function copyRecursive(src, dest) {
    const exists = fs.existsSync(src);
    const stats = exists && fs.statSync(src);
    const isDirectory = exists && stats.isDirectory();
    if (isDirectory) {
        fs.mkdirSync(dest, { recursive: true });
        fs.readdirSync(src).forEach((childItemName) => {
            copyRecursive(path.join(src, childItemName), path.join(dest, childItemName));
        });
    } else {
        fs.copyFileSync(src, dest);
    }
}

// 'config' must be included: modules under src/ import ../../config/*.js
// (e.g. src/api/PortalClient.js), so the packaged WGT needs those modules.
const foldersToCopy = ['config', 'css', 'src', 'views', 'assets'];
const filesToCopy = ['config.xml', 'index.html'];

foldersToCopy.forEach(folder => {
    const srcPath = path.join(PROJECT_ROOT, folder);
    if (fs.existsSync(srcPath)) {
        copyRecursive(srcPath, path.join(BUILD_DIR, folder));
    }
});

filesToCopy.forEach(file => {
    fs.copyFileSync(path.join(PROJECT_ROOT, file), path.join(BUILD_DIR, file));
});

// 2a. Sync the widget version attribute in the build copy with the source of
// truth (config/app.config.js), so the packaged widget can never drift.
const buildConfigXmlPath = path.join(BUILD_DIR, 'config.xml');
const buildConfigXml = fs.readFileSync(buildConfigXmlPath, 'utf8');
const versionPattern = /(<widget[^>]*\bversion=")[^"]*(")/;
if (!versionPattern.test(buildConfigXml)) {
    console.error('[Build] ERROR: cannot sync widget version: no version attribute found in config.xml.');
    process.exit(1);
}
fs.writeFileSync(buildConfigXmlPath, buildConfigXml.replace(versionPattern, `$1${APP_VERSION}$2`), 'utf8');
console.log(`[Build] Widget version synced to ${APP_VERSION} (source of truth: config/app.config.js).`);

console.log('[Build] Clean files copied to .buildResult.');

// 2c. Optional public-only privilege filter. A retail Samsung TV accepts the
// generic Tizen development distributor cert (tizen-distributor-signer.p12)
// WITHOUT a Samsung Developer account/DUID only when the package requests
// public-level privileges. Set TIZEN_PUBLIC_ONLY=1 to strip non-public
// privileges (avplay, keymanager, ...) from the packaged config.xml for that
// deployment target.
const TIZEN_PUBLIC_PRIVS = new Set([
    'http://tizen.org/privilege/internet',
]);
if (process.env.TIZEN_PUBLIC_ONLY) {
    let xml = fs.readFileSync(buildConfigXmlPath, 'utf8');
    xml = xml.replace(/<tizen:privilege name="[^"]*"\s*\/>/g, (m) => {
        const name = /name="([^"]*)"/.exec(m)[1];
        return TIZEN_PUBLIC_PRIVS.has(name) ? m : '';
    });
    fs.writeFileSync(buildConfigXmlPath, xml, 'utf8');
    console.log('[Build] TIZEN_PUBLIC_ONLY=1: privileges filtered to public level.');
}

// 2b. Select the runtime profile for the packaged build.
// The Tizen widget has no process.env at runtime, so the build rewrites the
// ACTIVE_PROFILE line in the copied config/app.config.js instead:
//   BUILD_PROFILE=prod  → tizenProd (debug off, production)
//   BUILD_PROFILE=dev   → tizenDev  (debug on, current default)
//   unset               → leave the source profile untouched
const BUILD_PROFILE_ALIASES = {
    'dev':        'tizenDev',
    'tizen dev':  'tizenDev',
    'tizendev':   'tizenDev',
    'prod':       'tizenProd',
    'production': 'tizenProd',
    'tizenprod':  'tizenProd'
};
const requestedProfile = (process.env.BUILD_PROFILE || '').trim().toLowerCase();

if (requestedProfile) {
    if (!(requestedProfile in BUILD_PROFILE_ALIASES)) {
        console.error(`[Build] ERROR: Unknown BUILD_PROFILE="${process.env.BUILD_PROFILE}". Valid values: "dev" or "prod".`);
        process.exit(1);
    }
    const profileName = BUILD_PROFILE_ALIASES[requestedProfile];
    const appConfigPath = path.join(BUILD_DIR, 'config', 'app.config.js');
    const appConfigSrc = fs.readFileSync(appConfigPath, 'utf8');
    const profilePattern = /const ACTIVE_PROFILE = PROFILES\.\w+;/;
    if (!profilePattern.test(appConfigSrc)) {
        console.error('[Build] ERROR: Cannot switch the build profile: the ACTIVE_PROFILE line was not found in config/app.config.js.');
        process.exit(1);
    }
    fs.writeFileSync(appConfigPath, appConfigSrc.replace(profilePattern, `const ACTIVE_PROFILE = PROFILES.${profileName};`), 'utf8');
    console.log(`[Build] Runtime profile set to "${profileName}" (BUILD_PROFILE=${process.env.BUILD_PROFILE}).`);
} else {
    console.log('[Build] Runtime profile unchanged from source (set BUILD_PROFILE=prod for a production build).');
}

// 3. Generate Build Info
console.log('[Build] Phase 3: Generating dist/build-info.json...');
if (!fs.existsSync(DIST_DIR)) {
    fs.mkdirSync(DIST_DIR, { recursive: true });
}

const buildInfo = {
    appName: "Xuper Samsung",
    appVersion: APP_VERSION,
    applicationId: "XupSamsung.XuperSamsung",
    packageId: "XupSamsung",
    buildTimestamp: new Date().toISOString(),
    runtime: "tizen",
    wgtFilename: WGT_FILENAME
};

fs.writeFileSync(
    path.join(DIST_DIR, 'build-info.json'),
    JSON.stringify(buildInfo, null, 2),
    'utf8'
);
console.log('[Build] dist/build-info.json written.');

// ── Minimal ZIP (STORE) writer ─────────────────────────────────────────────
// A Tizen web-app .wgt is just a ZIP archive whose root holds the payload
// (config.xml, index.html, src/, css/, assets/, ...). The official `tizen`
// CLI is not guaranteed to be present (it ships with Tizen Studio), so we can
// also emit an UNSIGNED .wgt with a self-contained, zero-dependency ZIP writer
// (STORE method, no compression). Signing for a physical TV still requires
// Tizen Studio + an author certificate; this produces a structure-valid WGT.
function crc32(buf) {
    let table = crc32.table;
    if (!table) {
        table = crc32.table = new Int32Array(256);
        for (let i = 0; i < 256; i++) {
            let c = i;
            for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
            table[i] = c;
        }
    }
    let crc = -1;
    for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xFF];
    return (crc ^ -1) >>> 0;
}

function collectZipEntries(rootDir) {
    const out = [];
    (function walk(abs, rel) {
        const entries = fs.readdirSync(abs).sort();
        for (const name of entries) {
            const absPath = path.join(abs, name);
            const relPath = rel ? rel + '/' + name : name;
            const st = fs.statSync(absPath);
            if (st.isDirectory()) walk(absPath, relPath);
            else out.push({ relPath, data: fs.readFileSync(absPath) });
        }
    })(rootDir, '');
    return out;
}

function writeStoreZip(entries) {
    const chunks = [];
    const central = [];
    let offset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
    const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

    for (const e of entries) {
        const nameBuf = Buffer.from(e.relPath, 'utf8');
        const crc = crc32(e.data);
        const size = e.data.length;
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);   // local file header sig
        local.writeUInt16LE(20, 4);           // version needed
        local.writeUInt16LE(0x0800, 6);      // flags: UTF-8 names
        local.writeUInt16LE(0, 8);            // compression: store
        local.writeUInt16LE(dosTime, 10);
        local.writeUInt16LE(dosDate, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(size, 18);        // compressed size
        local.writeUInt32LE(size, 22);        // uncompressed size
        local.writeUInt16LE(nameBuf.length, 26);
        local.writeUInt16LE(0, 28);           // extra len
        chunks.push(local, nameBuf, e.data);

        const cd = Buffer.alloc(46);
        cd.writeUInt32LE(0x02014b50, 0);     // central dir sig
        cd.writeUInt16LE(20, 4);              // version made by
        cd.writeUInt16LE(20, 6);              // version needed
        cd.writeUInt16LE(0x0800, 8);          // flags
        cd.writeUInt16LE(0, 10);              // compression
        cd.writeUInt16LE(dosTime, 12);
        cd.writeUInt16LE(dosDate, 14);
        cd.writeUInt32LE(crc, 16);
        cd.writeUInt32LE(size, 20);
        cd.writeUInt32LE(size, 24);
        cd.writeUInt16LE(nameBuf.length, 28);
        cd.writeUInt16LE(0, 30);              // extra
        cd.writeUInt16LE(0, 32);              // comment
        cd.writeUInt16LE(0, 34);              // disk start
        cd.writeUInt16LE(0, 36);              // internal attrs
        cd.writeUInt32LE(0, 38);              // external attrs
        cd.writeUInt32LE(offset, 42);         // local header offset
        central.push(cd, nameBuf);
        offset += local.length + nameBuf.length + size;
    }

    const cdBuf = Buffer.concat(central);
    const cdOffset = offset;
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);       // EOCD sig
    eocd.writeUInt16LE(0, 4);                 // disk number
    eocd.writeUInt16LE(0, 6);                 // disk with CD
    eocd.writeUInt16LE(entries.length, 8);   // entries this disk
    eocd.writeUInt16LE(entries.length, 10);  // total entries
    eocd.writeUInt32LE(cdBuf.length, 12);    // CD size
    eocd.writeUInt32LE(cdOffset, 16);         // CD offset
    eocd.writeUInt16LE(0, 20);                // comment len
    return Buffer.concat([...chunks, cdBuf, eocd]);
}

function writeWgtZip(targetPath) {
    const entries = collectZipEntries(BUILD_DIR);
    const buf = writeStoreZip(entries);
    fs.writeFileSync(targetPath, buf);
    return entries.length;
}

// 4. Detect Tizen CLI & Package WGT
console.log('[Build] Phase 4: Compiling Tizen package...');
let tizenCliAvailable = false;
try {
    // Attempt to execute tizen command
    execSync('tizen -version', { stdio: 'ignore' });
    tizenCliAvailable = true;
} catch (e) {
    try {
        execSync('tizen.bat -version', { stdio: 'ignore' });
        tizenCliAvailable = true;
    } catch (err) {
        // Not found in system PATH
    }
}

if (tizenCliAvailable) {
    console.log('[Build] Tizen CLI detected in environment PATH.');
    try {
        console.log('[Build] Running tizen build-web...');
        execSync(`tizen build-web -o "${BUILD_DIR}" "${BUILD_DIR}"`, { stdio: 'inherit' });

        console.log('[Build] Running tizen package...');
        // Note: We are packaging without a certificate to generate an UNSIGNED WGT.
        // Users can sign it later.
        execSync(`tizen package -t wgt -- "${BUILD_DIR}"`, { stdio: 'inherit' });

        // Move the generated WGT to root and name it correctly
        // The package command typically names it: <PackageId>.wgt (e.g. XupSamsung.wgt)
        const possibleWgtPath = path.join(BUILD_DIR, 'XupSamsung.wgt');
        const targetWgtPath = path.join(PROJECT_ROOT, WGT_FILENAME);

        if (fs.existsSync(possibleWgtPath)) {
            if (fs.existsSync(targetWgtPath)) {
                fs.unlinkSync(targetWgtPath);
            }
            fs.renameSync(possibleWgtPath, targetWgtPath);
            console.log(`[Build] SUCCESS: Unsigned WGT generated at: ${targetWgtPath}`);
        } else {
            // Check if any .wgt file was generated
            const files = fs.readdirSync(BUILD_DIR);
            const wgtFile = files.find(f => f.endsWith('.wgt'));
            if (wgtFile) {
                if (fs.existsSync(targetWgtPath)) {
                    fs.unlinkSync(targetWgtPath);
                }
                fs.renameSync(path.join(BUILD_DIR, wgtFile), targetWgtPath);
                console.log(`[Build] SUCCESS: Unsigned WGT generated at: ${targetWgtPath}`);
            } else {
                console.warn('[Build] Packaging completed, but WGT file was not found in .buildResult.');
            }
        }
    } catch (err) {
        console.error('[Build] Packaging command failed:', err.message);
        console.error('[Build] BLOCK: Packaging process encountered errors. Please check certificate configuration if you tried to sign.');
    }
} else {
    console.log('--------------------------------------------------');
    console.log('NOTE: Tizen Studio CLI was not found in PATH.');
    console.log('      Using the built-in ZIP packager to emit an UNSIGNED .wgt');
    console.log('      (structure-valid). Signing for a physical TV still requires');
    console.log('      Tizen Studio + an author certificate (see docs/TIZEN_SETUP.md).');
    console.log('--------------------------------------------------');
    const targetWgtPath = path.join(PROJECT_ROOT, WGT_FILENAME);
    const entryCount = writeWgtZip(targetWgtPath);
    console.log(`[Build] SUCCESS: unsigned WGT generated via ZIP fallback: ${targetWgtPath} (${entryCount} entries)`);
}
console.log('==================================================');
