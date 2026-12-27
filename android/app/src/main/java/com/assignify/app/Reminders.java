package com.assignify.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;
import java.io.File;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Keeps the reminder plan on the phone and Android's alarms in step with it. Runs
 * without the app: after a restart, an update or a change of the clock, and each time
 * an alarm goes off.
 */
final class Reminders {

    private static final int MAX_ALARMS = 50;
    private static final long SNOOZE = ReminderBook.HOUR;

    /** Told when a button on a notification was used while the app is open. */
    static volatile Runnable onAction;

    private static FileStore files;

    /** Read once. This process is the only one that changes the files. */
    private static ReminderBook loaded;

    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();

    /** For receivers: a long plan takes a moment, which would hold up the screen. */
    static void inBackground(BroadcastReceiver.PendingResult result, Runnable work) {
        WORK.execute(() -> {
            try {
                work.run();
            } catch (RuntimeException e) {
                // Crashing here, for example at every restart, would end all reminders.
                // Only the kind of error is logged, never the content of a task.
                Log.e("Assignify", "Reminder work failed: " + e.getClass().getSimpleName());
            } finally {
                result.finish(); // the phone may go back to sleep
            }
        });
    }

    /** Readable before the phone is first unlocked, so a restart at night doesn't stop reminders. */
    private static FileStore files(Context context) {
        if (files == null) {
            Context protectedContext = context.createDeviceProtectedStorageContext();
            files = new FileStore(new File(protectedContext.getNoBackupFilesDir(), "reminders"));
        }
        return files;
    }

    private static ReminderBook load(Context context) {
        if (loaded == null) loaded = new ReminderBook(files(context).get("plan"), files(context).get("state"));
        return loaded;
    }

    private static void save(Context context, ReminderBook book, boolean planToo) throws IOException {
        if (planToo) files(context).set("plan", book.plan());
        files(context).set("state", book.state());
    }

    /** Shows what is due and sets the next alarms. Safe to call at any time. */
    static synchronized void run(Context context) {
        ReminderBook book = load(context);
        long now = System.currentTimeMillis();
        List<ReminderBook.Due> due = book.takeDue(now);
        // Saved first: showing one twice is better than losing the rest to a crash
        trySave(context, book);
        setAlarms(context, book, now);
        Notifier.show(context, book, due, now);
        Notifier.keepFocus(context, book.focus());
        TaskWidget.update(context, book, now);
        for (ReminderBook.Due item : due) {
            if (item.type.equals(ReminderBook.FOCUS_DONE) || item.type.equals(ReminderBook.BREAK_DONE)) tellApp();
        }
    }

    static synchronized void replacePlan(Context context, JSONObject plan, boolean complete, Set<String> known) throws IOException {
        ReminderBook book = load(context);
        long now = System.currentTimeMillis();
        List<ReminderBook.Due> due = book.replace(plan, complete, known, now);
        save(context, book, true);
        setAlarms(context, book, now);
        Notifier.show(context, book, due, now);
        Notifier.hideFinished(context, book);
        TaskWidget.update(context, book, now);
    }

    static synchronized void done(Context context, String taskId) {
        ReminderBook book = load(context);
        long now = System.currentTimeMillis();
        if (!book.markDone(taskId, now)) return;
        trySave(context, book);
        setAlarms(context, book, now);
        Notifier.showDone(context, book.task(taskId));
        TaskWidget.update(context, book, now);
        tellApp();
    }

    static synchronized void undo(Context context, String taskId) {
        ReminderBook book = load(context);
        long now = System.currentTimeMillis();
        if (book.undoDone(taskId, now)) {
            trySave(context, book);
            setAlarms(context, book, now);
            TaskWidget.update(context, book, now);
            tellApp();
        }
        JSONObject task = book.task(taskId);
        if (task == null) Notifier.hide(context, taskId);
        else Notifier.showTask(context, task, now, true);
    }

    static synchronized void snooze(Context context, String taskId) {
        ReminderBook book = load(context);
        long now = System.currentTimeMillis();
        if (!book.snooze(taskId, now + SNOOZE)) {
            Notifier.hide(context, taskId);
            return;
        }
        trySave(context, book);
        setAlarms(context, book, now);
        Notifier.showSnoozed(context, book.task(taskId), now + SNOOZE);
    }

    static synchronized void startFocus(Context context, String taskId) {
        ReminderBook book = load(context);
        long now = System.currentTimeMillis();
        if (!book.startFocus(taskId, now)) return;
        trySave(context, book);
        setAlarms(context, book, now);
        Notifier.startFocus(context, book.focus());
        tellApp();
    }

    static synchronized void stopFocus(Context context) {
        ReminderBook book = load(context);
        long now = System.currentTimeMillis();
        Notifier.hideFocus(context);
        if (!book.stopFocus(now)) return;
        trySave(context, book);
        setAlarms(context, book, now);
        tellApp();
    }

    static synchronized JSONObject focus(Context context) {
        return load(context).focus();
    }

    static synchronized void updateWidget(Context context) {
        TaskWidget.update(context, load(context), System.currentTimeMillis());
    }

    static synchronized void test(Context context, long delay) throws IOException {
        ReminderBook book = load(context);
        long now = System.currentTimeMillis();
        book.test(now + delay);
        save(context, book, false);
        setAlarms(context, book, now);
    }

    static synchronized JSONArray actions(Context context) {
        return load(context).actions();
    }

    static synchronized void acknowledge(Context context, Set<String> ids) throws IOException {
        ReminderBook book = load(context);
        book.acknowledge(ids);
        save(context, book, false);
        setAlarms(context, book, System.currentTimeMillis());
    }

    /** The next alarm, or 0. */
    static synchronized long next(Context context) {
        List<Long> times = load(context).upcoming(System.currentTimeMillis(), 1);
        return times.isEmpty() ? 0 : times.get(0);
    }

    /** For logging out: nothing of this account stays behind. */
    static synchronized void clear(Context context) throws IOException {
        ReminderBook nothing = new ReminderBook(null, null);
        loaded = nothing;
        save(context, nothing, true);
        setAlarms(context, nothing, System.currentTimeMillis());
        Notifier.hideAll(context);
        TaskWidget.update(context, nothing, System.currentTimeMillis());
    }

    private static void trySave(Context context, ReminderBook book) {
        try {
            save(context, book, false);
        } catch (IOException e) {
            // The phone is full. Reminders still work, but may be shown twice.
        }
    }

    private static void tellApp() {
        Runnable listener = onAction;
        if (listener != null) listener.run();
    }

    // ---- Alarms ----

    static boolean canBeExact(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || context.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    private static void setAlarms(Context context, ReminderBook book, long now) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        List<Long> times = book.upcoming(now, MAX_ALARMS);
        boolean exact = canBeExact(context);
        for (int slot = 0; slot < MAX_ALARMS; slot++) {
            if (slot < times.size()) {
                PendingIntent intent = alarmIntent(context, slot, PendingIntent.FLAG_UPDATE_CURRENT);
                if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, times.get(slot), intent);
                else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, times.get(slot), intent);
            } else {
                PendingIntent old = alarmIntent(context, slot, PendingIntent.FLAG_NO_CREATE);
                if (old != null) alarms.cancel(old);
            }
        }
    }

    // An alarm only says "look at the plan now", so it can never show something outdated
    private static PendingIntent alarmIntent(Context context, int slot, int flag) {
        Intent intent = new Intent(context, ReminderReceiver.class).setAction(ReminderReceiver.ALARM);
        return PendingIntent.getBroadcast(context, slot, intent, flag | PendingIntent.FLAG_IMMUTABLE);
    }

    private Reminders() {}
}
