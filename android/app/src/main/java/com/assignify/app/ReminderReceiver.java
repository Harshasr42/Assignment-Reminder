package com.assignify.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Wakes up for alarms, buttons on notifications, and everything that makes Android forget alarms. */
public class ReminderReceiver extends BroadcastReceiver {

    static final String ALARM = "com.assignify.app.ALARM";
    static final String MIDNIGHT = "com.assignify.app.MIDNIGHT";
    static final String DONE = "com.assignify.app.DONE";
    static final String UNDO = "com.assignify.app.UNDO";
    static final String SNOOZE = "com.assignify.app.SNOOZE";
    static final String START_FOCUS = "com.assignify.app.START_FOCUS";
    static final String STOP_FOCUS = "com.assignify.app.STOP_FOCUS";
    static final String TASK_ID = "taskId";

    @Override
    public void onReceive(Context context, Intent intent) {
        Reminders.inBackground(goAsync(), () -> handle(context, intent.getAction(), intent.getStringExtra(TASK_ID)));
    }

    private static void handle(Context context, String action, String taskId) {
        if (taskId != null && DONE.equals(action)) Reminders.done(context, taskId);
        else if (taskId != null && UNDO.equals(action)) Reminders.undo(context, taskId);
        else if (taskId != null && SNOOZE.equals(action)) Reminders.snooze(context, taskId);
        else if (taskId != null && START_FOCUS.equals(action)) Reminders.startFocus(context, taskId);
        else if (STOP_FOCUS.equals(action)) Reminders.stopFocus(context);
        // An alarm, a restart, an app update, a new time or timezone, or permission for exact alarms
        else Reminders.run(context);
    }
}
