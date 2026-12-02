package vn.nhipdoi.spsu;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import android.widget.Toast;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

final class WorkbookDownload {
    private static final int MAX_BYTES = 12 * 1024 * 1024;
    private static final int CHUNK_CHARS = 32768;
    private static final String MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final String BIND_BRIDGE = """
        ((key, limit) => {
          window.addEventListener('message', function bind(event) {
            if (event.data !== key || event.ports.length !== 1) return;
            window.removeEventListener('message', bind);
            const port = event.ports[0];
            window.nhipAndroidSaveWorkbook = async (blob, name) => {
              if (blob.size <= 0 || blob.size > limit) throw new Error('File Excel cần nhỏ hơn 12 MB');
              port.postMessage(JSON.stringify({name, size: blob.size}));
              for (let offset = 0; offset < blob.size; offset += 24576) {
                const bytes = new Uint8Array(await blob.slice(offset, offset + 24576).arrayBuffer());
                port.postMessage(btoa(String.fromCharCode(...bytes)));
              }
              port.postMessage('!');
            };
          });
        })(%s, %d)
        """;

    private final Activity activity;
    private final WebView web;
    private final Uri origin;
    private final int requestCode;
    private WebMessagePort port;
    private File receiving;
    private OutputStream stream;
    private String name;
    private int expected;
    private int received;
    private File pendingSave;

    WorkbookDownload(Activity activity, WebView web, Uri origin, int requestCode) {
        this.activity = activity;
        this.web = web;
        this.origin = origin;
        this.requestCode = requestCode;
    }

    void connect() {
        disconnect();
        String key = UUID.randomUUID().toString();
        WebMessagePort[] channel = web.createWebMessageChannel();
        port = channel[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort source, WebMessage message) {
                if (port == source) accept(message.getData());
            }
        });
        // Transfer the port only to the first-party page, with no interface exposed to iframes.
        web.evaluateJavascript(String.format(java.util.Locale.ROOT, BIND_BRIDGE, JSONObject.quote(key), MAX_BYTES), ignored -> {
            if (port == channel[0]) web.postWebMessage(new WebMessage(key, new WebMessagePort[] { channel[1] }), origin);
            else channel[1].close();
        });
    }

    private void accept(String message) {
        if (message == null || message.length() > CHUNK_CHARS || pendingSave != null) return;
        try {
            if (message.startsWith("{")) {
                clearReceiving();
                JSONObject header = new JSONObject(message);
                expected = header.getInt("size");
                name = header.getString("name");
                if (expected < 1 || expected > MAX_BYTES || !name.endsWith(".xlsx") || name.length() > 120
                    || name.contains("/") || name.contains("\\") || name.chars().anyMatch(Character::isISOControl)) {
                    throw new IOException("Invalid workbook metadata");
                }
                receiving = File.createTempFile("nhip-workbook-", ".xlsx", activity.getCacheDir());
                stream = new BufferedOutputStream(new FileOutputStream(receiving));
            } else if (stream != null && message.equals("!")) {
                if (received != expected) throw new IOException("Incomplete workbook");
                stream.close();
                stream = null;
                pendingSave = receiving;
                receiving = null;
                activity.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType(MIME).putExtra(Intent.EXTRA_TITLE, name), requestCode);
            } else if (stream != null) {
                byte[] chunk = Base64.decode(message, Base64.NO_WRAP);
                if (received + chunk.length > expected) throw new IOException("Invalid workbook size");
                stream.write(chunk);
                received += chunk.length;
            }
        } catch (IOException | JSONException | IllegalArgumentException | ActivityNotFoundException failure) {
            clearReceiving();
            if (pendingSave != null) pendingSave.delete();
            pendingSave = null;
            toast("Chưa xuất được Excel");
        }
    }

    void finish(Uri destination) {
        File cached = pendingSave;
        pendingSave = null;
        if (cached == null) return;
        if (destination == null || !"content".equals(destination.getScheme())) {
            cached.delete();
            return;
        }
        new Thread(() -> {
            try (FileInputStream input = new FileInputStream(cached);
                    OutputStream output = activity.getContentResolver().openOutputStream(destination, "w")) {
                if (output == null) throw new IOException("Destination unavailable");
                byte[] buffer = new byte[16384];
                for (int count; (count = input.read(buffer)) != -1; ) output.write(buffer, 0, count);
                activity.runOnUiThread(() -> toast("Đã lưu tệp Excel"));
            } catch (IOException | SecurityException failure) {
                activity.runOnUiThread(() -> toast("Chưa lưu được tệp Excel"));
            } finally {
                cached.delete();
            }
        }, "nhip-save-workbook").start();
    }

    void disconnect() {
        if (port != null) port.close();
        port = null;
        clearReceiving();
    }

    void dispose() {
        disconnect();
        if (pendingSave != null) pendingSave.delete();
        pendingSave = null;
    }

    private void clearReceiving() {
        try { if (stream != null) stream.close(); } catch (IOException ignored) { }
        stream = null;
        if (receiving != null) receiving.delete();
        receiving = null;
        received = 0;
    }

    private void toast(String message) { Toast.makeText(activity, message, Toast.LENGTH_SHORT).show(); }
}
