import { APP_CONFIG } from '../../config/app.config.js';

/**
 * PortalClient.js
 * API layer wrapper for connecting to the server portal.
 * All functions return mocks in Phase 1 with TODOs for phase integrations.
 */
class PortalClientClass {
    constructor() {
        this.baseUrl = APP_CONFIG.api.portal;
        this.backupUrl = APP_CONFIG.api.backup;
        this.timeout = 10000; // 10s default timeout
    }

    /**
     * Helper to log network activity when debugging
     */
    _log(methodName, params = {}) {
        if (APP_CONFIG.debug) {
            console.log(`[PortalClient] Call: ${methodName}`, params);
        }
    }

    /**
     * Authenticate device identifier with portal backend
     * @param {string} deviceId 
     */
    async terminalAuth(deviceId) {
        this._log('terminalAuth', { deviceId });
        
        // TODO: Implement HTTP POST call to /api/v1/terminal/auth
        // Include payload: { device_id: deviceId, client_version: APP_CONFIG.version, platform: 'tizen' }
        
        return new Promise((resolve) => {
            setTimeout(() => {
                resolve({
                    success: true,
                    message: "Device Authorized",
                    token: "mocked_jwt_token_auth_xxxxxxxxx",
                    config: {
                        heartbeat_interval: 60
                    }
                });
            }, 500);
        });
    }

    /**
     * Authenticate user credentials
     * @param {string} username 
     * @param {string} password 
     */
    async login(username, password) {
        this._log('login', { username });

        // TODO: Implement HTTP POST request to /api/v1/user/login
        // Headers: Authorization: Bearer <terminalAuthToken>
        // Payload: { username, password }

        return new Promise((resolve) => {
            setTimeout(() => {
                resolve({
                    success: true,
                    token: "mocked_user_session_token_yyyyyyy",
                    user: {
                        id: 1024,
                        username: username,
                        role: "subscriber",
                        expiration: "2030-12-31T23:59:59Z"
                    }
                });
            }, 600);
        });
    }

    /**
     * Terminate user session
     */
    async logout() {
        this._log('logout');

        // TODO: Implement HTTP POST request to /api/v1/user/logout
        // Headers: Authorization: Bearer <userToken>

        return Promise.resolve({ success: true });
    }

    /**
     * Fetch Home page recommendations and category lists
     */
    async getHome() {
        this._log('getHome');

        // TODO: Implement HTTP GET request to /api/v1/home
        
        return Promise.resolve({
            hero_banner: {
                id: 1,
                title: "Destacado: Xuper 4K HDR Showcase",
                image: "assets/images/placeholder_banner.jpg",
                video_url: "http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4"
            },
            categories: [
                { id: "new_releases", name: "Estrenos VOD", items: [] },
                { id: "recommended", name: "Recomendados para ti", items: [] }
            ]
        });
    }

    /**
     * Fetch Live TV channels list
     */
    async getLiveData() {
        this._log('getLiveData');

        // TODO: Implement HTTP GET request to /api/v1/live/channels
        
        return Promise.resolve({
            channels: [
                { id: 101, name: "Xuper 4K Ultra", number: 1, stream_url: "http://mock-live/stream101.m3u8", logo: "" },
                { id: 102, name: "Hydra HD Live", number: 2, stream_url: "http://mock-live/stream102.m3u8", logo: "" },
                { id: 103, name: "Samsung Showcase TV", number: 3, stream_url: "http://mock-live/stream103.m3u8", logo: "" }
            ]
        });
    }

    /**
     * Authenticate playback request for a live channel
     * @param {number} channelId 
     */
    async startPlayLive(channelId) {
        this._log('startPlayLive', { channelId });

        // TODO: Implement HTTP POST to /api/v1/live/play
        // Payload: { channel_id: channelId }
        
        return Promise.resolve({
            success: true,
            stream_url: "http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4",
            drm: {
                type: "none" // Later can be "widevine" or "playready"
            }
        });
    }

    /**
     * Fetch VOD row content list
     * @param {string} columnId 
     */
    async getColumnContents(columnId) {
        this._log('getColumnContents', { columnId });

        // TODO: Implement HTTP GET to /api/v1/vod/columns/${columnId}

        return Promise.resolve({
            column_id: columnId,
            items: [
                { id: 201, title: "Sears HDR Demo Movie", type: "movie", url: "http://mock-vod/201" },
                { id: 202, title: "Nature UHD Showcase", type: "movie", url: "http://mock-vod/202" }
            ]
        });
    }

    /**
     * Authenticate playback request for a VOD item
     * @param {number} vodId 
     */
    async startPlayVOD(vodId) {
        this._log('startPlayVOD', { vodId });

        // TODO: Implement HTTP POST to /api/v1/vod/play
        // Payload: { vod_id: vodId }

        return Promise.resolve({
            success: true,
            stream_url: "http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4",
            drm: {
                type: "none"
            }
        });
    }

    /**
     * Fetch Electronic Program Guide schedule for a list of channel IDs
     * @param {number[]} channelIds 
     * @param {string} startTime - ISO string
     * @param {string} endTime - ISO string
     */
    async getProgram(channelIds, startTime, endTime) {
        this._log('getProgram', { channelIds, startTime, endTime });

        // TODO: Implement HTTP GET/POST request to fetch program schedules
        
        return Promise.resolve({
            programs: {
                101: [
                    { id: 5001, title: "Noticias Xuper", start: startTime, end: endTime, description: "Noticiero matutino principal." }
                ],
                102: [
                    { id: 5002, title: "Hydra Deportes", start: startTime, end: endTime, description: "Resumen de la jornada." }
                ]
            }
        });
    }

    /**
     * Send heartbeat tracking log to keep session alive
     */
    async heartbeat() {
        this._log('heartbeat');

        // TODO: Implement lightweight HTTP POST to /api/v1/session/heartbeat

        return Promise.resolve({ status: "alive" });
    }
}

export const PortalClient = new PortalClientClass();
