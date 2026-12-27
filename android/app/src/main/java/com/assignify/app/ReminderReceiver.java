package com.assignify.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Wakes up for alarms, buttons on notifications, and everything that makes Android forget alarms. */
public class ReminderReceiver extends BroadcastReceiver {

    static final String ALARM = "com.assignify.app.ALARM";
    static final String DONE = "com.assignify.app.DONE";
    static final String UNDO = "com.assignify.app.UNDO";
    static final String SNOOZE = "com.assignify.app.SNOOZE";
    static final String TASK_ID = "taskId";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        String taskId = intent.getStringExtra(TASK_ID);
        if (taskId != null && DONE.equals(action)) Reminders.done(context, taskId);
        else if (taskId != null && UNDO.equals(action)) Reminders.undo(context, taskId);
        else if (taskId != null && SNOOZE.equals(action)) Reminders.snooze(context, taskId);
        // An alarm, a restart, an app update, a new time or timezone, or permission for exact alarms
        else Reminders.run(context);
    }
}
