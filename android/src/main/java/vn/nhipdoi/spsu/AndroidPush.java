package vn.nhipdoi.spsu;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.webkit.CookieManager;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import androidx.core.app.NotificationCompat;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

final class AndroidPush {
    static final int PERMISSION_REQUEST = 4;
    private static final String CHANNEL = "nhip-doi-updates";
    private static final String OPEN_NOTICE = "vn.nhipdoi.spsu.OPEN_NOTICE";
    private static final String NOTICE = "nhip_notice";
    private static final Pattern UUID_PATTERN = Pattern.compile("[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}");
    private static final ExecutorService NETWORK = Executors.newSingleThreadExecutor();
    private static final String BIND_BRIDGE = """
        ((key) => {
          window.addEventListener('message', function bind(event) {
            if (event.data !== key || event.ports.length !== 1) return;
            window.removeEventListener('message', bind);
            window.nhipAndroidPush = memberId => event.ports[0].postMessage(memberId);
            window.dispatchEvent(new Event('nhip-android-push-ready'));
          });
        })(%s)
        """;

    private final Activity activity;
    private final WebView web;
    private final Uri origin;
    private WebMessagePort port;
    private String memberId = "";
    private int generation;
    private long nextRefreshAt;

    AndroidPush(Activity activity, WebView web, Uri origin) {
        this.activity = activity;
        this.web = web;
        this.origin = origin;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Thông báo Nhịp Đội", NotificationManager.IMPORTANCE_HIGH);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            manager(activity).createNotificationChannel(channel);
        }
    }

    void connect() {
        disconnect();
        String key = UUID.randomUUID().toString();
        WebMessagePort[] channel = web.createWebMessageChannel();
        port = channel[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort source, WebMessage message) {
                if (source != port || message.getData() == null || message.getData().length() > 120) return;
                String member = message.getData();
                if (!memberId.equals(member)) {
                    generation++;
                    nextRefreshAt = 0;
                }
                memberId = member;
                if (!member.equals(store(activity).getString("member", ""))) deactivate(activity);
                if (!member.isEmpty()) refresh();
            }
        });
        web.evaluateJavascript(String.format(java.util.Locale.ROOT, BIND_BRIDGE, JSONObject.quote(key)), ignored -> {
            if (port == channel[0]) web.postWebMessage(new WebMessage(key, new WebMessagePort[] { channel[1] }), origin);
            else channel[1].close();
        });
    }

    void disconnect() {
        if (port != null) port.close();
        port = null;
    }

    void dispose() {
        generation++;
        disconnect();
    }

    void permissionChanged() {
        nextRefreshAt = 0;
        refresh();
    }

    void refresh() {
        if (memberId.isEmpty()) return;
        if (store(activity).contains("binding") && !manager(activity).areNotificationsEnabled()) {
            deactivate(activity);
        }
        long now = SystemClock.elapsedRealtime();
        if (now < nextRefreshAt) return;
        String cookie = CookieManager.getInstance().getCookie(origin.toString());
        if (cookie == null || cookie.isEmpty()) return;
        nextRefreshAt = now + 30_000;
        String expectedMember = memberId;
        int current = generation;
        NETWORK.execute(() -> {
            try {
                HttpResponse response = call(cookie, null);
                activity.runOnUiThread(() -> {
                    if (current != generation) return;
                    if (response.status == 401) deactivate(activity);
                    if (response.status == 200 && response.body != null) configure(response.body, cookie, expectedMember, current);
                });
            } catch (IOException ignored) {
                // The next resume retries the network request.
            }
        });
    }

    private void configure(JSONObject options, String cookie, String expectedMember, int current) {
        if (!expectedMember.equals(options.optString("memberId"))) return;
        SharedPreferences prefs = store(activity);
        if (Build.VERSION.SDK_INT >= 33 &&
                activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            if (!prefs.getBoolean("permissionAsked", false)) {
                prefs.edit().putBoolean("permissionAsked", true).apply();
                activity.requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, PERMISSION_REQUEST);
            }
            return;
        }
        if (!manager(activity).areNotificationsEnabled()) return;
        try {
            FirebaseApp previous = FirebaseApp.getApps(activity).stream().findFirst().orElse(null);
            if (previous != null && !previous.getOptions().getApplicationId().equals(options.getString("appId"))) {
                deactivate(activity);
                previous.delete();
            }
            initializeFirebase(activity, options);
            synchronized (AndroidPush.class) {
                if (!prefs.contains("binding")) {
                    prefs.edit().putString("member", expectedMember).putString("binding", UUID.randomUUID().toString())
                        .putLong("version", prefs.getLong("version", 0) + 1).apply();
                }
                prefs.edit().putString("firebase", options.toString()).apply();
            }
            FirebaseMessaging messaging = FirebaseMessaging.getInstance();
            messaging.setAutoInitEnabled(true);
            messaging.getToken().addOnSuccessListener(token -> {
                if (current != generation) return;
                JSONObject data = installation(activity, "register", token, expectedMember);
                if (data != null) NETWORK.execute(() -> quietlySend(cookie, data));
            });
        } catch (JSONException | IllegalArgumentException | IllegalStateException ignored) {
            // Website access remains available if Google Play services or the push configuration are unavailable.
        }
    }

    static void restoreFirebase(Context context) {
        String saved = store(context).getString("firebase", "");
        if (saved.isEmpty()) return;
        try {
            initializeFirebase(context, new JSONObject(saved));
        } catch (JSONException | IllegalArgumentException ignored) { }
    }

    private static synchronized void initializeFirebase(Context context, JSONObject data) throws JSONException {
        if (!FirebaseApp.getApps(context).isEmpty()) return;
        FirebaseOptions options = new FirebaseOptions.Builder()
            .setApplicationId(data.getString("appId")).setApiKey(data.getString("apiKey"))
            .setProjectId(data.getString("projectId")).setGcmSenderId(data.getString("senderId")).build();
        FirebaseApp.initializeApp(context, options);
    }

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("nhip-push", Context.MODE_PRIVATE);
    }

    private static NotificationManager manager(Context context) {
        return context.getSystemService(NotificationManager.class);
    }

    private static synchronized JSONObject installation(Context context, String action, String token, String memberId) {
        SharedPreferences prefs = store(context);
        String binding = prefs.getString("binding", "");
        if (binding.isEmpty() || memberId != null && !memberId.equals(prefs.getString("member", ""))) return null;
        String install = prefs.getString("installation", "");
        if (install.isEmpty()) install = UUID.randomUUID().toString();
        long version = prefs.getLong("version", 0);
        if ("disable".equals(action) || token != null && !token.equals(prefs.getString("token", ""))) version++;
        SharedPreferences.Editor edit = prefs.edit().putString("installation", install).putLong("version", version);
        if (token != null) edit.putString("token", token);
        edit.apply();
        try {
            return new JSONObject().put("action", action).put("installation", install).put("binding", binding)
                .put("version", version).put("token", token).put("memberId", memberId);
        } catch (JSONException impossible) {
            return null;
        }
    }

    private static synchronized void deactivate(Context context) {
        SharedPreferences prefs = store(context);
        if (!prefs.contains("binding")) return;
        JSONObject data = installation(context, "disable", null, null);
        prefs.edit().remove("member").remove("binding").remove("token").remove("shown").apply();
        manager(context).cancelAll();
        if (data != null) NETWORK.execute(() -> quietlySend(null, data));
    }

    static void rotateToken(Context context, String token) {
        JSONObject data = installation(context, "rotate", token, null);
        if (data != null) quietlySend(null, data);
    }

    private static void quietlySend(String cookie, JSONObject data) {
        try {
            call(cookie, data);
        } catch (IOException ignored) { }
    }

    private static HttpResponse call(String cookie, JSONObject data) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(MainActivity.SITE + "/api/android-push").openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(4000);
        connection.setReadTimeout(4000);
        if (cookie != null) connection.setRequestProperty("Cookie", cookie);
        try {
            if (data != null) {
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setRequestProperty("Origin", MainActivity.SITE);
                byte[] bytes = data.toString().getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(bytes.length);
                connection.setDoOutput(true);
                try (OutputStream stream = connection.getOutputStream()) { stream.write(bytes); }
            }
            int status = connection.getResponseCode();
            if (data != null || status != 200) return new HttpResponse(status, null);
            try (InputStream stream = connection.getInputStream();
                 ByteArrayOutputStream collected = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[1024];
                for (int read; (read = stream.read(buffer)) != -1;) {
                    if (collected.size() + read > 8192) throw new IOException("Push options are too long");
                    collected.write(buffer, 0, read);
                }
                return new HttpResponse(status, new JSONObject(collected.toString("UTF-8")));
            } catch (JSONException failure) {
                throw new IOException("Invalid push options", failure);
            }
        } finally {
            connection.disconnect();
        }
    }

    private static final class HttpResponse {
        final int status;
        final JSONObject body;
        HttpResponse(int status, JSONObject body) { this.status = status; this.body = body; }
    }

    static String noticeFrom(Intent intent) {
        if (intent == null || !OPEN_NOTICE.equals(intent.getAction())) return null;
        String notice = intent.getStringExtra(NOTICE);
        intent.removeExtra(NOTICE);
        return notice != null && UUID_PATTERN.matcher(notice).matches() ? notice : null;
    }

    static synchronized void show(Context context, Map<String, String> data) {
        String notice = data.get("notice");
        String binding = data.get("binding");
        SharedPreferences prefs = store(context);
        NotificationManager manager = manager(context);
        if (notice == null || !UUID_PATTERN.matcher(notice).matches() || binding == null ||
            !binding.equals(prefs.getString("binding", "")) || !manager.areNotificationsEnabled() ||
            (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)) return;
        if (!rememberNotice(prefs, notice)) return;
        Intent open = new Intent(context, MainActivity.class).setAction(OPEN_NOTICE).putExtra(NOTICE, notice)
            .setData(Uri.parse(MainActivity.SITE + "/?thongBao=" + notice))
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification).setContentTitle(titleFor(data.get("kind")))
            .setContentText("Chạm để xem trong Nhịp Đội").setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_HIGH).setDefaults(NotificationCompat.DEFAULT_SOUND)
            .setContentIntent(tap).setAutoCancel(true).setOnlyAlertOnce(true).build();
        manager.notify(notice, 1, notification);
    }

    private static boolean rememberNotice(SharedPreferences prefs, String notice) {
        try {
            long now = System.currentTimeMillis();
            JSONObject shown = new JSONObject(prefs.getString("shown", "{}"));
            if (shown.optLong(notice) > now) return false;
            Iterator<String> ids = shown.keys();
            while (ids.hasNext()) if (shown.optLong(ids.next()) <= now) ids.remove();
            shown.put(notice, now + 86_400_000);
            prefs.edit().putString("shown", shown.toString()).apply();
        } catch (JSONException ignored) { }
        return true;
    }

    private static String titleFor(String kind) {
        if (kind == null) return "Thông báo Nhịp Đội";
        return switch (kind) {
            case "bulletin" -> "Bảng tin có bài mới";
            case "activity" -> "Hoạt động có cập nhật";
            case "duty" -> "Lịch trực có cập nhật";
            case "score" -> "Điểm của bạn có cập nhật";
            case "feedback" -> "Bạn có cập nhật Feedback";
            case "chat" -> "Bạn được nhắc trong Chat tổng";
            case "sharing" -> "Cupid có cập nhật";
            default -> "Thông báo Nhịp Đội";
        };
    }
}
