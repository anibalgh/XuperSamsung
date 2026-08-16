export const APP_CONFIG = {
    environment: "development", // "development" | "production"
    runtimeMode: "web",         // "web" | "tizen"
    version: "0.1.0",
    debug: true,
    showSimulator: true,        // Toggle virtual remote and TV bezel in web mode
    api: {
        portal: "",             // TODO: Real portal endpoint will be configured here
        backup: "",             // TODO: Backup portal endpoint
        epg: ""                 // TODO: EPG data source endpoint
    }
};
