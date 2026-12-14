/**
 * scripts/read-version.cjs
 *
 * Reads the application version from its single source of truth:
 * config/app.config.js (APP_CONFIG.version).
 *
 * The runtime app (browser/Tizen) imports that ESM module directly; this CJS
 * helper exists so the build/validate scripts can derive the WGT filename,
 * build-info and widget version from the same value (plan item A3).
 *
 * It first tries require() of the ESM module (Node >= 22.12 supports it) and
 * falls back to a text extraction for older Node versions.
 */

const fs = require('fs');
const path = require('path');

const APP_CONFIG_PATH = path.join(__dirname, '..', 'config', 'app.config.js');

function getAppVersion() {
    // Preferred path: real module load (Node >= 22.12 can require ESM).
    try {
        const mod = require(APP_CONFIG_PATH);
        if (mod && mod.APP_CONFIG && mod.APP_CONFIG.version) {
            return String(mod.APP_CONFIG.version);
        }
    } catch (_) {
        // Older Node: require() of ESM throws ERR_REQUIRE_ESM — fall through.
    }

    // Fallback: extract the version literal from the source text.
    const src = fs.readFileSync(APP_CONFIG_PATH, 'utf8');
    const match = src.match(/version:\s*"([^"]+)"/);
    if (!match) {
        console.error('[read-version] ERROR: cannot read APP_CONFIG.version from config/app.config.js');
        process.exit(1);
    }
    return match[1];
}

module.exports = { getAppVersion };