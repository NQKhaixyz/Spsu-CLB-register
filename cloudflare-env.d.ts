declare namespace Cloudflare {
  interface Env {
    INITIAL_ADMIN_PASSWORD?: string;
    INITIAL_MEMBER_PASSWORD?: string;
    CLUB_OWNER_EMAIL?: string;
    YOUTUBE_API_KEY?: string;
    FCM_ANDROID_CONFIG?: string;
    FCM_SERVICE_ACCOUNT?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
  }
}
