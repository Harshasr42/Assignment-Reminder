package com.assignify.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Shows notifications. One per task: a newer one takes the place of the last. */
final class Notifier {

    static final String DEADLINES = "deadlines";
    static final String SUMMARY = "summary";
    static final String MOTIVATION = "motivation";
    static final String FOCUS = "focus";
    static final String CLASSES = "classes";

    private static final int ID = 1;
    private static final String TASK_TAG = "task:";
    private static final long UNDO_TIME = 10_000;

    static void show(Context context, ReminderBook book, List<ReminderBook.Due> due, long now) {
        // One sound is enough when several come at once
        boolean quiet = false;
        for (ReminderBook.Due item : due) {
            try {
                if (showOne(context, book, item, now, quiet)) quiet = true;
            } catch (RuntimeException e) {
                // One that can't be shown must not stop the others
                Log.e("Assignify", "Reminder not shown: " + e.getClass().getSimpleName());
            }
        }
    }

    private static boolean showOne(Context context, ReminderBook book, ReminderBook.Due due, long now, boolean quiet) {
        JSONObject item = due.item;
        switch (due.type) {
            case ReminderBook.TASK:
                showTask(context, item, now, quiet);
                return true;
            case ReminderBook.TEST:
                post(context, "test", base(context, DEADLINES, "Reminders work", "This is how a deadline reminder will look.", quiet)
                    .setContentIntent(open(context, "today")));
                return true;
            case ReminderBook.SUMMARY:
                return showSummary(context, book, item, now, quiet);
            case ReminderBook.EVENING:
                return showEvening(context, book, item, quiet);
            case ReminderBook.WEEKLY:
                showWeekly(context, book, item, quiet);
                return true;
            case ReminderBook.CLASS:
                post(context, "class", base(context, CLASSES, item.optString("title"), item.optString("text"), quiet)
                    .setContentIntent(open(context, "today")));
                return true;
            case ReminderBook.FOCUS_DONE:
                showFocusDone(context, item, book.focus() != null);
                return true;
            case ReminderBook.BREAK_DONE:
                showBreakDone(context, item);
                return true;
            default:
                return false;
        }
    }

    static void showTask(Context context, JSONObject task, long now, boolean quiet) {
        String id = task.optString("id");
        long deadline = task.optLong("deadline");
        boolean exam = task.optBoolean("exam");
        // Don't ring in the exam room
        boolean silent = quiet || (exam && now >= deadline - ReminderBook.MINUTE);
        NotificationCompat.Builder builder = base(context, DEADLINES, task.optString("title"), Words.deadline(now, deadline, exam), silent)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setContentIntent(open(context, "task/" + id))
            .addAction(0, "Done", button(context, ReminderReceiver.DONE, id))
            .addAction(0, "Snooze 1 hour", button(context, ReminderReceiver.SNOOZE, id));
        String subject = task.optString("subject");
        if (!subject.isEmpty()) builder.setSubText(subject);
        post(context, TASK_TAG + id, builder);
    }

    static void showDone(Context context, JSONObject task) {
        String id = task.optString("id");
        post(context, TASK_TAG + id, base(context, DEADLINES, "Marked done", task.optString("title"), true)
            .setContentIntent(open(context, "task/" + id))
            .setTimeoutAfter(UNDO_TIME)
            .addAction(0, "Undo", button(context, ReminderReceiver.UNDO, id)));
    }

    static void showSnoozed(Context context, JSONObject task, long until) {
        String id = task.optString("id");
        post(context, TASK_TAG + id, base(context, DEADLINES, "Snoozed until " + Words.time(until), task.optString("title"), true)
            .setContentIntent(open(context, "task/" + id))
            .setTimeoutAfter(UNDO_TIME));
    }

    private static boolean showSummary(Context context, ReminderBook book, JSONObject note, long now, boolean quiet) {
        List<JSONObject> tasks = new ArrayList<>();
        for (String list : new String[] { "due", "late" }) {
            JSONArray ids = note.optJSONArray(list);
            for (int i = 0; ids != null && i < ids.length(); i++) {
                JSONObject task = book.task(ids.optString(i));
                if (task != null && !book.isDone(ids.optString(i))) tasks.add(task);
            }
        }
        Words.Summary summary = Words.summary(now, tasks);
        if (summary == null) return false;
        NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle();
        for (String line : summary.lines) style.addLine(line);
        post(context, SUMMARY, base(context, SUMMARY, summary.title, summary.text, quiet).setStyle(style).setContentIntent(open(context, "today")));
        return true;
    }

    private static boolean showEvening(Context context, ReminderBook book, JSONObject note, boolean quiet) {
        String task = note.optString("task");
        if (book.isDone(task)) return false;
        post(context, "evening", base(context, MOTIVATION, note.optString("title"), note.optString("text"), quiet)
            .setContentIntent(open(context, "task/" + task))
            .addAction(0, "Start focus", button(context, ReminderReceiver.START_FOCUS, task)));
        return true;
    }

    private static void showWeekly(Context context, ReminderBook book, JSONObject note, boolean quiet) {
        int[] since = book.finishedSince();
        JSONObject next = book.firstOpen(note.optJSONArray("next"));
        String[] words = Words.week(note.optInt("done") + since[0], note.optInt("onTime") + since[1], next == null ? null : next.optString("text"));
        post(context, "weekly", base(context, MOTIVATION, words[0], words[1], quiet).setContentIntent(open(context, "progress")));
    }

    // ---- Focus timer ----

    static void startFocus(Context context, JSONObject focus) {
        // The evening check-in has done its job
        NotificationManagerCompat.from(context).cancel("evening", ID);
        String title = "Focusing on " + focus.optString("title");
        post(context, FOCUS, countdown(context, focus, title, "Until " + Words.time(focus.optLong("end")), true)
            .addAction(0, "Stop", button(context, ReminderReceiver.STOP_FOCUS, focus.optString("taskId"))));
    }

    private static void showFocusDone(Context context, JSONObject focus, boolean hasBreak) {
        String task = focus.optString("taskId");
        if (hasBreak) {
            String text = focus.optString("title") + ". Take a break until " + Words.time(focus.optLong("end")) + ".";
            post(context, FOCUS, countdown(context, focus, "25 minutes done", text, false)
                .addAction(0, "Skip break", button(context, ReminderReceiver.START_FOCUS, task))
                .addAction(0, "Stop", button(context, ReminderReceiver.STOP_FOCUS, task)));
        } else {
            post(context, FOCUS, base(context, FOCUS, "25 minutes done", focus.optString("title") + ". Nicely done.", false)
                .setContentIntent(open(context, "task/" + task))
                .addAction(0, "Another 25 minutes", button(context, ReminderReceiver.START_FOCUS, task)));
        }
    }

    private static void showBreakDone(Context context, JSONObject focus) {
        String task = focus.optString("taskId");
        post(context, FOCUS, base(context, FOCUS, "Break's over", "Ready for another 25 minutes of " + focus.optString("title") + "?", false)
            .setContentIntent(open(context, "task/" + task))
            .addAction(0, "Start focus", button(context, ReminderReceiver.START_FOCUS, task)));
    }

    /** Puts the running timer back after a restart of the phone. */
    static void keepFocus(Context context, JSONObject focus) {
        if (focus == null || !ReminderBook.isFocusing(focus)) return;
        for (StatusBarNotification shown : context.getSystemService(NotificationManager.class).getActiveNotifications()) {
            if (FOCUS.equals(shown.getTag())) return;
        }
        startFocus(context, focus);
    }

    static void hideFocus(Context context) {
        NotificationManagerCompat.from(context).cancel(FOCUS, ID);
    }

    private static NotificationCompat.Builder countdown(Context context, JSONObject focus, String title, String text, boolean silent) {
        return base(context, FOCUS, title, text, silent)
            .setContentIntent(open(context, "task/" + focus.optString("taskId")))
            .setOngoing(true)
            .setAutoCancel(false)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setWhen(focus.optLong("end"))
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setChronometerCountDown(true);
    }

    static void hide(Context context, String taskId) {
        NotificationManagerCompat.from(context).cancel(TASK_TAG + taskId, ID);
    }

    /** Takes away reminders for tasks that were finished or deleted in the app. */
    static void hideFinished(Context context, ReminderBook book) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        for (StatusBarNotification shown : manager.getActiveNotifications()) {
            String tag = shown.getTag();
            if (tag == null || !tag.startsWith(TASK_TAG)) continue;
            String id = tag.substring(TASK_TAG.length());
            // "Marked done" stays for its 10 seconds
            boolean leavesByItself = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && shown.getNotification().getTimeoutAfter() > 0;
            if (book.task(id) == null && !leavesByItself) manager.cancel(tag, shown.getId());
        }
    }

    static void hideAll(Context context) {
        NotificationManagerCompat.from(context).cancelAll();
    }

    // ---- Building blocks ----

    private static NotificationCompat.Builder base(Context context, String channel, String title, String text, boolean silent) {
        return new NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.brand))
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(channel.equals(DEADLINES) ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setSilent(silent)
            .setAutoCancel(true);
    }

    private static void post(Context context, String tag, NotificationCompat.Builder builder) {
        createChannels(context);
        try {
            NotificationManagerCompat.from(context).notify(tag, ID, builder.build());
        } catch (SecurityException e) {
            // Notifications aren't allowed. The app shows a banner about it.
        }
    }

    /** Opens the app at "today", "progress" or "task/" and an id. */
    static PendingIntent open(Context context, String target) {
        Intent intent = new Intent(context, MainActivity.class)
            .setAction(AssignifyPlugin.OPEN)
            .setData(Uri.fromParts("assignify", target, null))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent button(Context context, String action, String taskId) {
        Intent intent = new Intent(context, ReminderReceiver.class)
            .setAction(action)
            .setData(Uri.fromParts("assignify", taskId, null)) // makes it different for each task
            .putExtra(ReminderReceiver.TASK_ID, taskId);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** One channel per kind, so each can be silenced in the phone's settings. */
    static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.deleteNotificationChannel("default"); // from the plugin used up to version 1.1
        channel(manager, DEADLINES, "Deadlines", "Reminders before a task is due", NotificationManager.IMPORTANCE_HIGH);
        channel(manager, SUMMARY, "Morning summary", "What is due today and what is overdue", NotificationManager.IMPORTANCE_DEFAULT);
        channel(manager, MOTIVATION, "Motivation", "Evening check-in and weekly review", NotificationManager.IMPORTANCE_DEFAULT);
        channel(manager, FOCUS, "Focus timer", "The running timer, and when it ends", NotificationManager.IMPORTANCE_HIGH);
        channel(manager, CLASSES, "Classes", "10 minutes before a class", NotificationManager.IMPORTANCE_HIGH);
    }

    private static void channel(NotificationManager manager, String id, String name, String description, int importance) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(id, name, importance);
        channel.setDescription(description);
        manager.createNotificationChannel(channel);
    }

    private Notifier() {}
}
