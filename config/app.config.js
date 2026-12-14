// Environment Profiles
const PROFILES = {
    web: {
        environment: "development",
        runtimeMode: "web",
        debug: true,
        showSimulator: true,
    },
    tizenDev: {
        environment: "development",
        runtimeMode: "tizen",
        debug: true,
        showSimulator: false,
    },
    tizenProd: {
        environment: "production",
        runtimeMode: "tizen",
        debug: false,
        showSimulator: false,
    }
};

// Set active profile for the build/runtime.
// For the test WGT, we use TIZEN DEVELOPMENT as required.
const ACTIVE_PROFILE = PROFILES.tizenDev;

export const APP_CONFIG = {
    environment: ACTIVE_PROFILE.environment,
    runtimeMode: ACTIVE_PROFILE.runtimeMode,
    // SINGLE SOURCE OF TRUTH for the app version. scripts/build-tizen.js and
    // scripts/validate-wgt.js derive the WGT filename, build-info and the
    // config.xml copy from this value; package.json mirrors it (keep in sync).
    version: "0.2.0",
    debug: ACTIVE_PROFILE.debug,
    showSimulator: ACTIVE_PROFILE.showSimulator,
    api: {
        portal: "",             // TODO: Real portal endpoint will be configured here
        backup: "",             // TODO: Backup portal endpoint
        epg: ""                 // TODO: EPG data source endpoint
    }
};
