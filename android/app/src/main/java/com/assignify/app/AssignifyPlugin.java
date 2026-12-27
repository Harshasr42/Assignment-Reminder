package com.assignify.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.ActivityManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.CalendarContract;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** What the web part of the app can ask Android to do. See src/lib/native.ts. */
@CapacitorPlugin(
    name = "Assignify",
    permissions = @Permission(alias = AssignifyPlugin.NOTIFICATIONS, strings = Manifest.permission.POST_NOTIFICATIONS)
)
public class AssignifyPlugin extends Plugin {

    static final String NOTIFICATIONS = "notifications";
    static final String OPEN = "com.assignify.app.OPEN";
    private static final long TEST_DELAY = 10_000;
    private static final int MAX_SHARED = 20_000;

    private FileStore store;
    private final Runnable onAction = () -> notifyListeners("actions", new JSObject());

    @Override
    public void load() {
        // Not in backups: old unsent changes restored on a new phone could undo newer ones
        store = new FileStore(new File(getContext().getNoBackupFilesDir(), "store"));
        bridge.getWebView().addJavascriptInterface(new SavedValues(), "AssignifySaved");
        Reminders.onAction = onAction;
    }

    @Override
    protected void handleOnDestroy() {
        if (Reminders.onAction == onAction) Reminders.onAction = null;
    }

    // ---- Saved values ----

    /**
     * Reads everything at once when the app starts. A direct call takes a fraction of the
     * time a plugin call needs for a few hundred tasks. The WebView only ever shows this
     * app's own pages. Links open in the browser.
     */
    private final class SavedValues {

        /** With `separately`, each value is a string of its own, so a damaged one can be skipped. */
        @JavascriptInterface
        public String load(boolean separately) {
            waitForSaves();
            if (separately) return new JSONObject(store.all()).toString();
            // Each value is JSON already, so the parts only have to be joined
            StringBuilder json = new StringBuilder("{");
            for (Map.Entry<String, String> entry : store.all().entrySet()) {
                if (json.length() > 1) json.append(',');
                json.append('"').append(entry.getKey()).append("\":").append(entry.getValue());
            }
            return json.append('}').toString();
        }

        /** Saves run one after another on another thread. After a reload, the last ones may still be waiting. */
        private void waitForSaves() {
            CountDownLatch saved = new CountDownLatch(1);
            bridge.execute(saved::countDown);
            try {
                saved.await(5, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
    }

    @PluginMethod
    public void storeSet(PluginCall call) {
        try {
            store.set(call.getString("key", ""), call.getString("value"));
            call.resolve();
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Could not save");
        }
    }

    // ---- Reminders ----

    @PluginMethod
    public void setReminders(PluginCall call) {
        JSObject plan = call.getObject("plan");
        if (plan == null) {
            call.reject("No plan");
            return;
        }
        try {
            Reminders.replacePlan(getContext(), plan, call.getBoolean("complete", false), strings(call.getArray("known")));
            call.resolve();
        } catch (IOException e) {
            call.reject("Could not save the reminders");
        }
    }

    @PluginMethod
    public void clearReminders(PluginCall call) {
        try {
            Reminders.clear(getContext());
            call.resolve();
        } catch (IOException e) {
            call.reject("Could not clear the reminders");
        }
    }

    @PluginMethod
    public void takeActions(PluginCall call) {
        call.resolve(new JSObject().put("actions", Reminders.actions(getContext())));
    }

    @PluginMethod
    public void finishActions(PluginCall call) {
        try {
            Reminders.acknowledge(getContext(), strings(call.getArray("ids")));
            call.resolve();
        } catch (IOException e) {
            call.reject("Could not save");
        }
    }

    @PluginMethod
    public void testReminder(PluginCall call) {
        try {
            Reminders.test(getContext(), TEST_DELAY);
            call.resolve();
        } catch (IOException e) {
            call.reject("Could not set the test reminder");
        }
    }

    // ---- Focus timer ----

    @PluginMethod
    public void startFocus(PluginCall call) {
        Reminders.startFocus(getContext(), call.getString("taskId", ""));
        focusState(call);
    }

    @PluginMethod
    public void stopFocus(PluginCall call) {
        Reminders.stopFocus(getContext());
        focusState(call);
    }

    @PluginMethod
    public void focusState(PluginCall call) {
        JSObject result = new JSObject();
        JSONObject focus = Reminders.focus(getContext());
        if (focus != null) result.put("focus", focus);
        call.resolve(result);
    }

    // ---- Widget ----

    /** Android asks the user, then puts the widget on the home screen. */
    @PluginMethod
    public void addWidget(PluginCall call) {
        boolean asked = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AppWidgetManager manager = getContext().getSystemService(AppWidgetManager.class);
            asked = manager.isRequestPinAppWidgetSupported()
                && manager.requestPinAppWidget(new ComponentName(getContext(), TaskWidget.class), null, null);
        }
        call.resolve(new JSObject().put("asked", asked));
    }

    // ---- Files and calendar ----

    /** The user picks the place, so no permission is needed. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type", "text/plain"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "assignify.txt"));
        try {
            startActivityForResult(call, intent, "filePicked");
        } catch (ActivityNotFoundException e) {
            call.reject("No app can save files");
        }
    }

    @ActivityCallback
    private void filePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri target = result.getData() == null ? null : result.getData().getData();
        if (target == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        // "wt" also shortens a longer file that is replaced
        try (OutputStream out = getContext().getContentResolver().openOutputStream(target, "wt")) {
            if (out == null) throw new IOException("Not writable");
            out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            call.resolve(new JSObject().put("saved", true));
        } catch (IOException | SecurityException e) {
            call.reject("Could not write the file");
        }
    }

    /** Opens the calendar app with the event filled in. The user saves it there. */
    @PluginMethod
    public void addToCalendar(PluginCall call) {
        long time = call.getLong("time", 0L);
        Intent intent = new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, call.getString("title", ""))
            .putExtra(CalendarContract.Events.DESCRIPTION, call.getString("notes", ""))
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, time)
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, time);
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No calendar app");
        }
    }

    private static Set<String> strings(JSArray array) {
        Set<String> values = new HashSet<>();
        for (int i = 0; array != null && i < array.length(); i++) values.add(array.optString(i));
        return values;
    }

    // ---- What Android allows ----

    @PluginMethod
    public void reminderStatus(PluginCall call) {
        call.resolve(status());
    }

    private JSObject status() {
        Context context = getContext();
        PermissionState permission = getPermissionState(NOTIFICATIONS);
        return new JSObject()
            .put("notifications", notificationsAllowed())
            .put("canAsk", Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && (permission == PermissionState.PROMPT || permission == PermissionState.PROMPT_WITH_RATIONALE))
            .put("exact", Reminders.canBeExact(context))
            .put("background", ignoresBatterySaving() && !isRestricted())
            .put("next", Reminders.next(context))
            .put("maker", Build.MANUFACTURER.toLowerCase(Locale.ROOT));
    }

    private boolean notificationsAllowed() {
        return NotificationManagerCompat.from(getContext()).areNotificationsEnabled() && !isChannelOff();
    }

    private boolean isChannelOff() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
        Notifier.createChannels(getContext());
        NotificationChannel channel = getContext().getSystemService(NotificationManager.class).getNotificationChannel(Notifier.DEADLINES);
        return channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE;
    }

    private boolean ignoresBatterySaving() {
        return getContext().getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    private boolean isRestricted() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && getContext().getSystemService(ActivityManager.class).isBackgroundRestricted();
    }

    @PluginMethod
    public void askForNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || getPermissionState(NOTIFICATIONS) == PermissionState.GRANTED) {
            call.resolve(status());
        } else {
            requestPermissionForAlias(NOTIFICATIONS, call, "notificationsAnswered");
        }
    }

    @PermissionCallback
    private void notificationsAnswered(PluginCall call) {
        call.resolve(status());
    }

    @SuppressLint("BatteryLife") // this app's whole purpose is arriving on time
    @PluginMethod
    public void openSettings(PluginCall call) {
        String app = getContext().getPackageName();
        Uri packageUri = Uri.fromParts("package", app, null);
        Intent intent = null;
        switch (call.getString("screen", "")) {
            case "notifications":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    boolean appIsOff = !NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
                    intent = new Intent(appIsOff ? Settings.ACTION_APP_NOTIFICATION_SETTINGS : Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, app)
                        .putExtra(Settings.EXTRA_CHANNEL_ID, Notifier.DEADLINES);
                }
                break;
            case "exact":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, packageUri);
                break;
            case "background":
                if (!ignoresBatterySaving()) intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, packageUri);
                break;
            default:
        }
        Intent appInfo = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri);
        try {
            getActivity().startActivity(intent != null ? intent : appInfo);
        } catch (ActivityNotFoundException | SecurityException e) {
            getActivity().startActivity(appInfo);
        }
        call.resolve();
    }

    // ---- Opened from a notification, a shortcut or another app ----

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (text != null && !text.trim().isEmpty()) {
                if (text.length() > MAX_SHARED) text = text.substring(0, MAX_SHARED);
                notifyListeners("open", new JSObject().put("screen", "new").put("text", text), true);
            }
            return;
        }
        if (!OPEN.equals(intent.getAction()) || intent.getData() == null) return;
        String[] target = intent.getData().getSchemeSpecificPart().split("/", 2);
        JSObject data = new JSObject().put("screen", target[0]);
        if (target.length > 1) data.put("id", target[1]);
        notifyListeners("open", data, true);
    }
}
