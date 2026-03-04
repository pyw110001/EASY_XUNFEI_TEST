const crypto = require('crypto');

/**
 * Xunfei Helper for API Signature and Request Formatting
 */
class XfHelper {
    constructor(appId, apiKey, apiSecret) {
        this.appId = appId;
        this.apiKey = apiKey;
        this.apiSecret = apiSecret;
    }

    /**
     * Generate ASR Signature and Headers
     */
    getAsrHeaders(host, path, method = 'POST') {
        const date = new Date().toUTCString();
        const requestLine = `${method} ${path} HTTP/1.1`;

        // Digest calculation: SHA-256 for empty body during initial calculation/headers setup
        // Note: For ASR small file upload, the digest is fixed as SHA-256 of empty string if body is empty or managed by form-data
        // Actually Xunfei ASR doc says: Digest="SHA-256=47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=" (SHA256 of empty string)
        const digest = "SHA-256=47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=";

        const signatureOrigin = `host: ${host}\ndate: ${date}\n${requestLine}\ndigest: ${digest}`;
        const signature = crypto.createHmac('sha256', this.apiSecret)
            .update(signatureOrigin)
            .digest('base64');

        const authorization = `api_key="${this.apiKey}", algorithm="hmac-sha256", headers="host date request-line digest", signature="${signature}"`;

        return {
            'host': host,
            'date': date,
            'authorization': authorization,
            'digest': digest
        };
    }

    /**
     * Generate TTS Authorization URL params
     */
    getTtsAuthParams() {
        const host = 'tts-api.xfyun.cn';
        const date = new Date().toUTCString();
        const requestLine = `GET /v2/tts HTTP/1.1`;

        const signatureOrigin = `host: ${host}\ndate: ${date}\n${requestLine}`;
        const signature = crypto.createHmac('sha256', this.apiSecret)
            .update(signatureOrigin)
            .digest('base64');

        const authorizationOrigin = `api_key="${this.apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
        const authorization = Buffer.from(authorizationOrigin).toString('base64');

        return {
            authorization,
            date: encodeURIComponent(date),
            host
        };
    }

    /**
     * Generate Voice Dictation (Real-time ASR) Authorization URL params
     */
    getRtAsrAuthParams() {
        const host = 'iat-api.xfyun.cn';
        const date = new Date().toUTCString();
        const requestLine = `GET /v2/iat HTTP/1.1`;

        const signatureOrigin = `host: ${host}\ndate: ${date}\n${requestLine}`;
        const signature = crypto.createHmac('sha256', this.apiSecret)
            .update(signatureOrigin)
            .digest('base64');

        const authorizationOrigin = `api_key="${this.apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
        const authorization = Buffer.from(authorizationOrigin).toString('base64');

        return {
            authorization,
            date: encodeURIComponent(date),
            host
        };
    }
}

module.exports = XfHelper;
