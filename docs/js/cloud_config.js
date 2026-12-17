// Cloud Sync & Zero-Trust Edge API Configuration
// All privileged operations (Auth, Admin, Teacher, Hub, Leaderboard, Self-Only Sync)
// run server-side through Cloudflare Workers + Cloudflare D1 (ec-vocab-prod).
window.EC_CLOUD_CONFIG = {
    EDGE_FUNCTION_URL: 'https://ec-api.checkriver.com'
};
