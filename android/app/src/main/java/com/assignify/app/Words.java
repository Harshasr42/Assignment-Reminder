package com.assignify.app;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import org.json.JSONObject;

/** The text of reminders, worked out when they're shown so it's right even if they're late. */
final class Words {

    private static final long MINUTE = ReminderBook.MINUTE;

    static String time(long at) {
        return new SimpleDateFormat("h:mm a", Locale.ENGLISH).format(new Date(at));
    }

    private static String day(long at) {
        return new SimpleDateFormat("EEE d MMM", Locale.ENGLISH).format(new Date(at));
    }

    /** Whole days on the calendar, whatever the time of day. */
    static int daysBetween(long from, long to) {
        // Noon, so that a clock change can't turn a day into 23 hours
        return (int) Math.round((noon(to) - noon(from)) / (double) ReminderBook.DAY);
    }

    private static long noon(long at) {
        Calendar day = Calendar.getInstance();
        day.setTimeInMillis(at);
        day.set(Calendar.HOUR_OF_DAY, 12);
        day.set(Calendar.MINUTE, 0);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        return day.getTimeInMillis();
    }

    /** "Due in 1 hour, 5:00 PM" */
    static String deadline(long now, long deadline, boolean exam) {
        long minutes = Math.round((deadline - now) / (double) MINUTE);
        int days = daysBetween(now, deadline);
        String what = exam ? "Exam" : "Due";
        if (minutes < -1) return passed(deadline, days, exam);
        if (minutes <= 1) return (exam ? "Exam starts now, " : "Due now, ") + time(deadline);
        if (minutes < 12 * 60) return what + " in " + duration(minutes) + ", " + time(deadline);
        if (days == 0) return what + " today, " + time(deadline);
        if (days == 1) return what + " tomorrow, " + time(deadline);
        return what + " in " + days + " days, " + day(deadline) + ", " + time(deadline);
    }

    private static String passed(long deadline, int days, boolean exam) {
        String when = days == 0 ? "at " + time(deadline) : (days == -1 ? "yesterday, " : day(deadline) + ", ") + time(deadline);
        return exam ? "Was " + when : "Was due " + when + ". Already finished? Tap Done.";
    }

    private static String duration(long minutes) {
        long hours = Math.round(minutes / 60.0);
        long rest = minutes % 60;
        // Close to the deadline, "2 hours" would be too vague for 90 minutes
        if (minutes < 180 && rest > 2 && rest < 58) {
            hours = minutes / 60;
            return (hours == 0 ? "" : hours == 1 ? "1 hour " : hours + " hours ") + rest + " minutes";
        }
        return hours == 0 ? minutes + " minutes" : hours == 1 ? "1 hour" : hours + " hours";
    }

    /** A title, a one-line text, and a line for each task. */
    static final class Summary {

        String title;
        String text;
        List<String> lines = new ArrayList<>();
    }

    private static final int LINES = 5;

    /** Null when nothing is left to report. */
    static Summary summary(long now, List<JSONObject> tasks) {
        List<String> due = new ArrayList<>();
        List<String> late = new ArrayList<>();
        for (JSONObject task : tasks) {
            long deadline = task.optLong("deadline");
            String title = task.optString("title");
            if (deadline >= now) due.add(title + ", " + time(deadline));
            else if (!task.optBoolean("exam")) late.add(title + ", overdue");
        }
        int count = due.size() + late.size();
        if (count == 0) return null;

        Summary summary = new Summary();
        summary.title = due.isEmpty() ? late.size() + " overdue"
            : late.isEmpty() ? due.size() + " due today" : due.size() + " due today, " + late.size() + " overdue";
        summary.lines.addAll(due);
        summary.lines.addAll(late);
        summary.text = summary.lines.get(0) + (count > 1 ? " and " + (count - 1) + " more" : "");
        if (count > LINES) {
            summary.lines.subList(LINES, count).clear();
            summary.lines.add("and " + (count - LINES) + " more");
        }
        return summary;
    }

    /** "Today, 5:00 PM" */
    static String due(long now, long deadline) {
        int days = daysBetween(now, deadline);
        return (days == 0 ? "Today" : days == 1 ? "Tomorrow" : days == -1 ? "Yesterday" : day(deadline)) + ", " + time(deadline);
    }

    /** Title and text of the weekly review. `next` is like "Maths, Tuesday", or null. */
    static String[] week(int done, int onTime, String next) {
        String title = done == 0 ? "Your week ahead"
            : done + " done this week" + (onTime == 0 ? "" : done == onTime ? ", all on time" : ", " + onTime + " on time");
        return new String[] { title, next == null ? "Nothing else is waiting. Enjoy your evening." : "Next up: " + next + "." };
    }

    private Words() {}
}
