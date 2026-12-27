package com.assignify.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.UserManager;
import android.view.View;
import android.widget.RemoteViews;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import org.json.JSONObject;

/** The home screen widget: the next three deadlines and a button for a new task. */
public class TaskWidget extends AppWidgetProvider {

    private static final int[] ROWS = { R.id.row1, R.id.row2, R.id.row3 };
    private static final int[] TITLES = { R.id.title1, R.id.title2, R.id.title3 };
    private static final int[] TIMES = { R.id.time1, R.id.time2, R.id.time3 };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        Reminders.inBackground(goAsync(), () -> Reminders.updateWidget(context));
    }

    static void update(Context context, ReminderBook book, long now) {
        // There is no home screen before the phone is first unlocked
        if (!context.getSystemService(UserManager.class).isUserUnlocked()) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName widget = new ComponentName(context, TaskWidget.class);
        if (manager == null || manager.getAppWidgetIds(widget).length == 0) return;
        manager.updateAppWidget(widget, build(context, book, now));
        refreshAtMidnight(context, now);
    }

    private static RemoteViews build(Context context, ReminderBook book, long now) {
        List<JSONObject> next = new ArrayList<>();
        int today = 0;
        for (JSONObject task : book.tasks()) {
            long deadline = task.optLong("deadline");
            if (deadline < now || book.isDone(task.optString("id"))) continue;
            next.add(task);
            if (Words.daysBetween(now, deadline) == 0) today++;
        }
        Collections.sort(next, (a, b) -> Long.compare(a.optLong("deadline"), b.optLong("deadline")));

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget);
        views.setTextViewText(R.id.headline, today > 0 ? today + " due today" : "Nothing due today");
        views.setOnClickPendingIntent(R.id.widget, Notifier.open(context, "today"));
        views.setOnClickPendingIntent(R.id.add, Notifier.open(context, "new"));
        views.setViewVisibility(R.id.empty, next.isEmpty() ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.empty, book.uid().isEmpty() ? "Open Assignify to see your tasks" : "Nothing ahead. Enjoy the free time.");
        for (int i = 0; i < ROWS.length; i++) {
            boolean shown = i < next.size();
            views.setViewVisibility(ROWS[i], shown ? View.VISIBLE : View.GONE);
            if (!shown) continue;
            JSONObject task = next.get(i);
            views.setTextViewText(TITLES[i], task.optString("title"));
            views.setTextViewText(TIMES[i], Words.due(now, task.optLong("deadline")));
            views.setOnClickPendingIntent(ROWS[i], Notifier.open(context, "task/" + task.optString("id")));
        }
        return views;
    }

    // "Tomorrow" becomes "Today". This may wait until the phone wakes up anyway.
    private static void refreshAtMidnight(Context context, long now) {
        Calendar midnight = Calendar.getInstance();
        midnight.setTimeInMillis(now);
        midnight.add(Calendar.DAY_OF_MONTH, 1);
        midnight.set(Calendar.HOUR_OF_DAY, 0);
        midnight.set(Calendar.MINUTE, 0);
        midnight.set(Calendar.SECOND, 1);
        Intent intent = new Intent(context, ReminderReceiver.class).setAction(ReminderReceiver.MIDNIGHT);
        PendingIntent refresh = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        context.getSystemService(AlarmManager.class).set(AlarmManager.RTC, midnight.getTimeInMillis(), refresh);
    }
}
