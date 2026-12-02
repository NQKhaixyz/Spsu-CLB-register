package vn.nhipdoi.spsu;

import android.app.Application;

public final class PushApplication extends Application {
    @Override public void onCreate() {
        super.onCreate();
        AndroidPush.restoreFirebase(this);
    }
}
