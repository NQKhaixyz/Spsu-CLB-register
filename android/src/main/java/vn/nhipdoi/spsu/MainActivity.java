package vn.nhipdoi.spsu;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.Gravity;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import java.io.File;
import java.io.IOException;
import java.util.Arrays;

public final class MainActivity extends Activity {
    static final String SITE = "https://nhip-spsu-c1.concept-sunjinvn.chatgpt.site";
    private static final Uri SITE_ORIGIN = Uri.parse(SITE);
    private static final int PICK_FILE = 1;
    private static final int TAKE_PHOTO = 2;
    private static final int SAVE_WORKBOOK = 3;

    private FrameLayout root;
    private WebView web;
    private ProgressBar loading;
    private LinearLayout errorPanel;
    private WorkbookDownload workbook;
    private AndroidPush push;
    private android.view.View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private ValueCallback<Uri[]> fileCallback;
    private File photoFile;
    private Uri photoUri;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.app_background));
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets edges = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            return insets;
        });

        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.app_background));
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        loading = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        root.addView(loading, new FrameLayout.LayoutParams(-1, dp(3), Gravity.TOP));
        createErrorPanel();
        setContentView(root);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), root);
        bars.setAppearanceLightStatusBars(true);
        bars.setAppearanceLightNavigationBars(true);

        workbook = new WorkbookDownload(this, web, SITE_ORIGIN, SAVE_WORKBOOK);
        push = new AndroidPush(this, web, SITE_ORIGIN);
        configureWebView();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        String notice = AndroidPush.noticeFrom(getIntent());
        if (notice != null) openNotice(notice);
        else if (state == null || web.restoreState(state) == null) web.loadUrl(SITE + "/");
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String notice = AndroidPush.noticeFrom(intent);
        if (notice != null) openNotice(notice);
    }

    private void openNotice(String notice) {
        web.loadUrl(SITE + "/?thongBao=" + notice);
    }

    @Override protected void onResume() {
        super.onResume();
        if (push != null) push.refresh();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == AndroidPush.PERMISSION_REQUEST) push.permissionChanged();
    }

    private void configureWebView() {
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " NhipDoiAndroid/1");
        CookieManager.getInstance().setAcceptCookie(true);
        web.setDownloadListener(this::downloadFile);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri destination = request.getUrl();
                if (!request.isForMainFrame() || isTeamOrigin(destination)) return false;
                openExternal(destination);
                return true;
            }

            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                workbook.disconnect();
                push.disconnect();
                errorPanel.setVisibility(android.view.View.GONE);
                loading.setVisibility(android.view.View.VISIBLE);
            }

            @Override public void onPageFinished(WebView view, String url) {
                loading.setVisibility(android.view.View.GONE);
                if (isTeamOrigin(Uri.parse(url)) && errorPanel.getVisibility() != android.view.View.VISIBLE) {
                    CookieManager.getInstance().flush();
                    workbook.connect();
                    push.connect();
                }
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showConnectionError();
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
                if (request.isForMainFrame() && error.getStatusCode() >= 500) showConnectionError();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int progress) {
                loading.setProgress(progress);
            }

            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                if (params.isCaptureEnabled() && Arrays.stream(params.getAcceptTypes()).anyMatch(type -> type.startsWith("image/"))
                    && openCamera()) return true;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (ActivityNotFoundException failure) {
                    fileCallback.onReceiveValue(null);
                    fileCallback = null;
                    toast("Không tìm thấy trình chọn tệp");
                }
                return true;
            }

            @Override public void onShowCustomView(android.view.View view, CustomViewCallback callback) {
                if (fullscreen != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreen = view;
                fullscreenCallback = callback;
                root.addView(view, new FrameLayout.LayoutParams(-1, -1));
                web.setVisibility(android.view.View.INVISIBLE);
            }

            @Override public void onHideCustomView() { closeFullscreen(); }
        });
    }

    private boolean openCamera() {
        try {
            File folder = new File(getCacheDir(), "capture");
            if (!folder.isDirectory() && !folder.mkdirs()) return false;
            File[] expired = folder.listFiles(file -> file.lastModified() < System.currentTimeMillis() - 86400000L);
            if (expired != null) for (File file : expired) file.delete();
            photoFile = File.createTempFile("minh-chung-", ".jpg", folder);
            photoUri = FileProvider.getUriForFile(this, getPackageName() + ".photos", photoFile);
            Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT, photoUri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            camera.setClipData(ClipData.newRawUri("Minh chứng", photoUri));
            startActivityForResult(camera, TAKE_PHOTO);
            return true;
        } catch (ActivityNotFoundException | IOException failure) {
            if (photoFile != null) photoFile.delete();
            photoFile = null;
            photoUri = null;
            return false;
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == SAVE_WORKBOOK) {
            workbook.finish(resultCode == RESULT_OK && data != null ? data.getData() : null);
        } else if (requestCode == TAKE_PHOTO || requestCode == PICK_FILE) {
            Uri[] files = null;
            if (requestCode == TAKE_PHOTO) {
                if (photoUri != null) revokeUriPermission(photoUri, Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                if (resultCode == RESULT_OK && photoFile != null && photoFile.length() > 0) files = new Uri[] { photoUri };
                else if (photoFile != null) photoFile.delete();
                photoFile = null;
                photoUri = null;
            } else if (resultCode == RESULT_OK) {
                Uri[] picked = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                if (picked != null) files = Arrays.stream(picked)
                    .filter(uri -> "content".equals(uri.getScheme()) && !(getPackageName() + ".photos").equals(uri.getAuthority()))
                    .toArray(Uri[]::new);
            }
            if (fileCallback != null) fileCallback.onReceiveValue(files != null && files.length > 0 ? files : null);
            fileCallback = null;
        }
    }

    private void downloadFile(String url, String userAgent, String disposition, String mime, long length) {
        Uri destination = Uri.parse(url);
        if (!isTeamOrigin(destination)) {
            openExternal(destination);
            return;
        }
        String fileName = URLUtil.guessFileName(url, disposition, mime);
        DownloadManager.Request request = new DownloadManager.Request(destination)
            .setTitle(fileName)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        if (mime != null) request.setMimeType(mime);
        if (userAgent != null) request.addRequestHeader("User-Agent", userAgent);
        String cookies = "/api/bulletin-media".equals(destination.getPath()) ? CookieManager.getInstance().getCookie(url) : null;
        if (cookies != null) request.addRequestHeader("Cookie", cookies);
        if (Build.VERSION.SDK_INT >= 29) request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
        else request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, fileName);
        try {
            getSystemService(DownloadManager.class).enqueue(request);
            toast("Đang tải tệp");
        } catch (RuntimeException failure) {
            toast("Chưa tải được tệp");
        }
    }

    private static boolean isTeamOrigin(Uri url) {
        return "https".equals(url.getScheme()) && SITE_ORIGIN.getHost().equalsIgnoreCase(url.getHost())
            && url.getUserInfo() == null && (url.getPort() == -1 || url.getPort() == 443);
    }

    private void openExternal(Uri url) {
        String scheme = url.getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme) && !"mailto".equals(scheme) && !"tel".equals(scheme)) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
        catch (ActivityNotFoundException failure) { toast("Không mở được liên kết"); }
    }

    private void createErrorPanel() {
        errorPanel = new LinearLayout(this);
        errorPanel.setOrientation(LinearLayout.VERTICAL);
        errorPanel.setGravity(Gravity.CENTER);
        errorPanel.setBackgroundColor(getColor(R.color.app_background));
        errorPanel.setPadding(dp(24), dp(24), dp(24), dp(24));
        TextView message = new TextView(this);
        message.setText("Chưa kết nối được Nhịp Đội");
        message.setTextSize(18);
        errorPanel.addView(message);
        Button retry = new Button(this);
        retry.setText("Thử lại");
        retry.setOnClickListener(view -> {
            if (web.getUrl() != null && isTeamOrigin(Uri.parse(web.getUrl()))) web.reload();
            else web.loadUrl(SITE + "/");
        });
        errorPanel.addView(retry);
        root.addView(errorPanel, new FrameLayout.LayoutParams(-1, -1));
        errorPanel.setVisibility(android.view.View.GONE);
    }

    private void showConnectionError() {
        loading.setVisibility(android.view.View.GONE);
        errorPanel.setVisibility(android.view.View.VISIBLE);
    }

    private void closeFullscreen() {
        if (fullscreen == null) return;
        root.removeView(fullscreen);
        fullscreen = null;
        web.setVisibility(android.view.View.VISIBLE);
        fullscreenCallback.onCustomViewHidden();
        fullscreenCallback = null;
    }

    private void goBack() {
        if (fullscreen != null) closeFullscreen();
        else if (web.canGoBack()) web.goBack();
        else finish();
    }

    @Override public void onBackPressed() { goBack(); }
    @Override protected void onPause() { CookieManager.getInstance().flush(); super.onPause(); }
    @Override protected void onSaveInstanceState(Bundle state) { web.saveState(state); super.onSaveInstanceState(state); }
    @Override protected void onDestroy() {
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        workbook.dispose();
        push.dispose();
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_SHORT).show(); }
}
