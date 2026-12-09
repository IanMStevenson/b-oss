package uk.co.salientpoint.bmobile;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;
import java.net.CookieHandler;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    // Local, single-project plugins (not npm packages) — app-architecture.md §16's "small custom
    // plugin" for toggling the BlipfotoWebLinkAlias link activity, §20's font-scale reader,
    // FLW-12's share-to-Blipfoto entry point (ACTION_SEND isn't a URL @capacitor/app can see), and
    // FLW-20's "force new sign-in" embedded-WebView OAuth round (@capacitor/browser's Custom Tabs
    // has no isolated/incognito mode, so a genuinely fresh login needs an Activity this app owns),
    // and a Firebase-configured check so a build without google-services.json can't crash on push
    // registration (PushAvailabilityPlugin).
    registerPlugin(BlipfotoLinksPlugin.class);
    registerPlugin(AccessibilityPlugin.class);
    registerPlugin(ShareIntentPlugin.class);
    registerPlugin(EmbeddedAuthPlugin.class);
    registerPlugin(SiteSessionPlugin.class); // the member's own website session, for extra photos
    registerPlugin(PushAvailabilityPlugin.class);
    registerPlugin(MediaSavePlugin.class); // saves an entry photo into the gallery (Download)
    registerPlugin(PhotoPickPlugin.class); // gallery pick that also returns the photo's embedded GPS
    registerPlugin(ThemePlugin.class); // colour theme: window/WebView background and night mode
    // The chosen theme, before the Activity or its WebView exist (b-oss#549): night mode first, so
    // the Activity is created already light or dark, and then the page colour behind the WebView,
    // so there is no white flash before the web layer paints its own theme.
    String themePreference = ThemePlugin.storedPreference(this);
    ThemePlugin.applyNightMode(themePreference);
    super.onCreate(savedInstanceState);
    EdgeToEdge.enable(this);
    // Capacitor's built-in cookie plugin has just made the WebView's cookie store the process's default
    // CookieHandler, so native HTTP (CapacitorHttp) would send the website login a WebView holds on
    // every request to blipfoto.com, and the app's anonymous page reads (platform/siteText.ts) would act
    // as that member (b-oss#1064). This app's native requests authenticate with bearer tokens and
    // never rely on cookies, so none are sent or kept. The WebViews' own cookies are unaffected.
    CookieHandler.setDefault(null);
    // The website login that 1.6.1 and earlier left in the shared cookie store, cleared once (b-oss#1064).
    SiteProfiles.clearLegacyDefaultCookies(this);
    ThemePlugin.applyBackground(this, getBridge().getWebView(), themePreference);
    createNotificationChannels();
  }

  // BridgeActivity's own onNewIntent already forwards a VIEW-action URL into appUrlOpen (the
  // bmobile:// warm-start path platform/deepLinks.ts wraps) — this only adds the ACTION_SEND
  // case on top, via ShareIntentPlugin's own JS listener event rather than duplicating its
  // Intent-parsing logic here.
  @Override
  public void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    PluginHandle handle = getBridge().getPlugin("ShareIntent");
    if (handle != null) {
      ((ShareIntentPlugin) handle.getInstance()).handleNewIntent(intent);
    }
  }

  // app-architecture.md §17: a notification channel per category (activity, system alerts,
  // reminders) so users can tune them in system settings. Created once, idempotently,
  // at every launch (createNotificationChannel is a no-op if the channel already exists with the
  // same id) rather than only on first install, since channel settings can't be created lazily
  // from within a background push/notification handler. b-push's fcm.ts sets a matching
  // android.notification.channel_id on every message it sends; platform/localNotifications.ts
  // sets 'reminders' on the daily-reminder schedule. There is no 'uploads' channel: the app posts
  // no upload-progress notification.
  private void createNotificationChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationManager manager = getSystemService(NotificationManager.class);
    if (manager == null) return;

    manager.createNotificationChannel(
        new NotificationChannel("activity", "Activity", NotificationManager.IMPORTANCE_DEFAULT));
    NotificationChannel systemAlerts =
        new NotificationChannel(
            "system_alerts", "System alerts", NotificationManager.IMPORTANCE_HIGH);
    manager.createNotificationChannel(systemAlerts);
    manager.createNotificationChannel(
        new NotificationChannel("reminders", "Reminders", NotificationManager.IMPORTANCE_DEFAULT));
    // Earlier builds created an unused "Uploads" channel; drop it from existing installs.
    manager.deleteNotificationChannel("uploads");
  }
}
