package vn.nhipdoi.spsu;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public final class PushMessagingService extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage message) {
        AndroidPush.show(this, message.getData());
    }

    @Override public void onNewToken(String token) {
        AndroidPush.rotateToken(this, token);
    }
}
