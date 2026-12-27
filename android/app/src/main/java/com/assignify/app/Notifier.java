package com.assignify.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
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

    private static final int ID = 1;
    private static final String TASK_TAG = "task:";
    private static final long UNDO_TIME = 10_000;

    static void show(Context context, ReminderBook book, List<ReminderBook.Due> due, long now) {
        // One sound is enough when several come at once
        boolean quiet = false;
        for (ReminderBook.Due item : due) {
            switch (item.type) {
                case ReminderBook.TASK:
                    showTask(context, item.item, now, quiet);
                    break;
                case ReminderBook.TEST:
                    post(context, "test", base(context, DEADLINES, "Reminders work", "This is how a deadline reminder will look.", quiet)
                        .setContentIntent(open(context, "today")));
                    break;
                case ReminderBook.SUMMARY:
                    if (!showSummary(context, book, item.item, now, quiet)) continue;
                    break;
                case ReminderBook.EVENING:
                    if (!showEvening(context, book, item.item, quiet)) continue;
                    break;
                case ReminderBook.WEEKLY:
                    showWeekly(context, book, item.item, quiet);
                    break;
                default:
                    continue;
            }
            quiet = true;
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
            .setContentIntent(open(context, "task/" + task)));
        return true;
    }

    private static void showWeekly(Context context, ReminderBook book, JSONObject note, boolean quiet) {
        int[] since = book.finishedSince();
        JSONObject next = book.firstOpen(note.optJSONArray("next"));
        String[] words = Words.week(note.optInt("done") + since[0], note.optInt("onTime") + since[1], next == null ? null : next.optString("text"));
        post(context, "weekly", base(context, MOTIVATION, words[0], words[1], quiet).setContentIntent(open(context, "progress")));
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
            if (book.task(id) == null && shown.getNotification().getTimeoutAfter() == 0) manager.cancel(tag, shown.getId());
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
    }

    private static void channel(NotificationManager manager, String id, String name, String description, int importance) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(id, name, importance);
        channel.setDescription(description);
        manager.createNotificationChannel(channel);
    }

    private Notifier() {}
}
