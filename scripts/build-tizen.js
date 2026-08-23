const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log('==================================================');
console.log('  Xuper Samsung Tizen Web Build System');
console.log('==================================================');

const PROJECT_ROOT = path.join(__dirname, '..');
const BUILD_DIR = path.join(PROJECT_ROOT, '.buildResult');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const WGT_FILENAME = 'XuperSamsung-0.1.0.wgt';

// 1. Validate Source Files
console.log('[Build] Phase 1: Validating source files...');
const requiredFiles = ['config.xml', 'index.html', 'package.json', 'config/app.config.js'];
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

const foldersToCopy = ['css', 'src', 'views', 'assets'];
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

console.log('[Build] Clean files copied to .buildResult.');

// 3. Generate Build Info
console.log('[Build] Phase 3: Generating dist/build-info.json...');
if (!fs.existsSync(DIST_DIR)) {
    fs.mkdirSync(DIST_DIR, { recursive: true });
}

const buildInfo = {
    appName: "Xuper Samsung",
    appVersion: "0.1.0",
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
    console.log('WARNING: Tizen Studio CLI tools were not found.');
    console.log('Missing component: Tizen Studio (tizen CLI command).');
    console.log('To generate the .wgt package, you must either:');
    console.log('  1. Install Tizen Studio with TV Extension Tools.');
    console.log('  2. Add the path "C:\\tizen-studio\\tools\\ide\\bin" to your environment variables.');
    console.log('  3. Or import the prepared ".buildResult" directory into Tizen Studio IDE.');
    console.log('--------------------------------------------------');
    console.log('[Build] Project compiled in directory: .buildResult/');
    console.log('[Build] STATUS: build succeeded (prepared folder) but packaging was skipped.');
}
console.log('==================================================');
