package com.assignify.app;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The plan the app sent (see src/services/reminder-plan.ts) and what has happened since:
 * which reminders were shown, and what was marked done or snoozed from a notification.
 * Uses no Android classes, so its rules are tested on a PC.
 */
final class ReminderBook {

    static final long MINUTE = 60_000L;
    static final long HOUR = 60 * MINUTE;
    static final long DAY = 24 * HOUR;

    /** The app was opened just as a reminder came due: still show it. Older ones it shows itself. */
    private static final long JUST_NOW = 2 * MINUTE;

    static final String TASK = "task";
    static final String TEST = "test";
    static final String SUMMARY = "summary";
    static final String EVENING = "evening";
    static final String WEEKLY = "weekly";
    static final String CLASS = "class";
    static final String FOCUS_DONE = "focusDone";
    static final String BREAK_DONE = "breakDone";

    static final long FOCUS = 25 * MINUTE;
    static final long BREAK = 5 * MINUTE;

    /** Time to tick a task off after handing it in, as in src/services/stats.ts. */
    private static final long GRACE = HOUR;

    /** Something to show now. */
    static final class Due {

        final String type; // TASK, TEST or the type of a note
        final JSONObject item;
        final long at;

        Due(String type, JSONObject item, long at) {
            this.type = type;
            this.item = item;
            this.at = at;
        }

        String id() {
            return item.optString("id");
        }
    }

    private JSONObject plan;
    private JSONObject state;

    ReminderBook(String plan, String state) {
        this.plan = parse(plan);
        this.state = parse(state);
    }

    String plan() {
        return plan.toString();
    }

    String state() {
        return state.toString();
    }

    String uid() {
        return plan.optString("uid");
    }

    // ---- Showing reminders ----

    /**
     * What came due since the last call, one entry per task. Each reminder is returned
     * once. After a gap, such as the phone being off, only a task's newest one counts.
     */
    List<Due> takeDue(long now) {
        List<Due> due = new ArrayList<>();
        // The clock is wrong, as after a flat battery. Wait until it has been set.
        if (now < plan.optLong("madeAt") - DAY) return due;

        long handled = state.optLong("handled", now);
        if (handled > now + MINUTE) handled = now; // the clock was set back
        for (JSONObject task : tasks()) {
            if (isDone(task)) continue;
            long latest = 0;
            for (long time : taskTimes(task)) {
                if (time > handled && time <= now) latest = Math.max(latest, time);
            }
            if (latest > 0) due.add(new Due(TASK, task, latest));
        }
        for (JSONObject note : list(plan, "notes")) {
            long at = time(note.opt("at"));
            if (at > handled && at <= now && now < time(note.opt("until"))) due.add(new Due(note.optString("type"), note, at));
        }
        takeFocus(due, now);
        long test = state.optLong("test");
        if (test > 0 && test <= now) {
            due.add(new Due(TEST, new JSONObject(), test));
            state.remove("test");
        }
        JSONObject snoozed = map("snoozed");
        for (String id : keys(snoozed)) if (snoozed.optLong(id) <= now) snoozed.remove(id);
        put(state, "handled", Math.max(handled, now));
        return due;
    }

    /** The next times to wake up, at most `max` of them. */
    List<Long> upcoming(long now, int max) {
        TreeSet<Long> times = new TreeSet<>();
        for (JSONObject task : tasks()) {
            if (!isDone(task)) times.addAll(taskTimes(task));
        }
        for (JSONObject note : list(plan, "notes")) times.add(time(note.opt("at")));
        times.add(state.optLong("test"));
        if (focus() != null) times.add(focus().optLong("end"));
        List<Long> next = new ArrayList<>(times.tailSet(now, false));
        return next.size() > max ? next.subList(0, max) : next;
    }

    private List<Long> taskTimes(JSONObject task) {
        List<Long> times = new ArrayList<>();
        long deadline = task.optLong("deadline");
        JSONArray planned = task.optJSONArray("times");
        for (int i = 0; planned != null && i < planned.length(); i++) {
            long time = time(planned.opt(i));
            // In another timezone, 6 PM can turn out to be after the deadline
            if (time > 0 && time <= deadline) times.add(time);
        }
        long followUp = time(task.opt("followUp"));
        if (followUp > 0) times.add(followUp);
        long snooze = map("snoozed").optLong(task.optString("id"));
        if (snooze > 0) times.add(snooze);
        return times;
    }

    // ---- The app sends a new plan ----

    /**
     * Replaces the plan. `complete` is false when the app only knows the tasks saved on
     * the phone. Then tasks missing from the new plan keep their reminders, unless the
     * app says it knows them: those were finished or deleted.
     */
    List<Due> replace(JSONObject next, boolean complete, Set<String> known, long now) {
        List<Due> due = new ArrayList<>();
        boolean sameUser = uid().equals(next.optString("uid"));
        if (sameUser) {
            for (Due item : takeDue(now)) if (item.at > now - JUST_NOW) due.add(item);
        } else {
            state = new JSONObject();
        }

        JSONArray tasks = array(next, "tasks");
        Set<String> open = new HashSet<>();
        for (JSONObject task : list(next, "tasks")) open.add(task.optString("id"));
        if (sameUser && !complete) {
            for (JSONObject task : tasks()) {
                String id = task.optString("id");
                if (!open.contains(id) && !known.contains(id)) {
                    tasks.put(task);
                    open.add(id);
                }
            }
        }
        plan = next;

        Set<String> showing = new HashSet<>();
        for (Iterator<Due> it = due.iterator(); it.hasNext(); ) {
            Due item = it.next();
            if (item.type.equals(TASK) && !open.contains(item.id())) it.remove();
            else showing.add(item.id());
        }
        // Reminders that came due while the plan was on its way here
        put(state, "handled", Math.min(plan.optLong("madeAt", now), now));
        for (Due item : takeDue(now)) if (!showing.contains(item.id())) due.add(item);
        return due;
    }

    // ---- Buttons on a notification ----

    JSONObject task(String id) {
        for (JSONObject task : tasks()) if (task.optString("id").equals(id)) return task;
        return null;
    }

    private boolean isDone(JSONObject task) {
        return map("done").has(task.optString("id"));
    }

    boolean isDone(String taskId) {
        return map("done").has(taskId);
    }

    /** False if there is nothing to do, for example after a second tap. */
    boolean markDone(String taskId, long now) {
        if (task(taskId) == null || isDone(taskId)) return false;
        put(map("done"), taskId, now);
        record(taskId, "done", now);
        return true;
    }

    boolean undoDone(String taskId, long now) {
        if (!isDone(taskId)) return false;
        map("done").remove(taskId);
        record(taskId, "undo", now);
        return true;
    }

    boolean snooze(String taskId, long until) {
        if (task(taskId) == null || isDone(taskId)) return false;
        put(map("snoozed"), taskId, until);
        return true;
    }

    /** Finished from notifications since the plan was made: how many, and how many of them on time. */
    int[] finishedSince() {
        int count = 0;
        int onTime = 0;
        JSONObject done = map("done");
        for (String id : keys(done)) {
            JSONObject task = task(id);
            if (task == null) continue;
            count++;
            if (done.optLong(id) <= task.optLong("deadline") + GRACE) onTime++;
        }
        return new int[] { count, onTime };
    }

    /** The first of these that isn't finished, or null. */
    JSONObject firstOpen(JSONArray items) {
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item != null && !isDone(item.optString("id"))) return item;
        }
        return null;
    }

    // ---- Focus timer ----

    /** What is running: taskId, title, phase ("focus" or "break"), start and end. Or null. */
    JSONObject focus() {
        return state.optJSONObject("focus");
    }

    boolean startFocus(String taskId, long now) {
        JSONObject task = task(taskId);
        if (task == null) return false;
        stopFocus(now);
        JSONObject focus = new JSONObject();
        put(focus, "taskId", taskId);
        put(focus, "title", task.optString("title"));
        setPhase(focus, "focus", now, FOCUS);
        put(state, "focus", focus);
        return true;
    }

    /** Ends the timer early. The time so far counts. */
    boolean stopFocus(long now) {
        JSONObject focus = focus();
        if (focus == null) return false;
        if (isFocusing(focus)) recordFocus(focus, Math.min(now, focus.optLong("end")) - focus.optLong("start"), now);
        state.remove("focus");
        return true;
    }

    private void takeFocus(List<Due> due, long now) {
        JSONObject focus = focus();
        if (focus == null || focus.optLong("end") > now) return;
        long end = focus.optLong("end");
        if (isFocusing(focus)) {
            recordFocus(focus, FOCUS, now);
            due.add(new Due(FOCUS_DONE, focus, end));
            // After a restart the break may be over as well
            if (end + BREAK > now) setPhase(focus, "break", end, BREAK);
            else state.remove("focus");
        } else {
            due.add(new Due(BREAK_DONE, focus, end));
            state.remove("focus");
        }
    }

    static boolean isFocusing(JSONObject focus) {
        return "focus".equals(focus.optString("phase"));
    }

    private static void setPhase(JSONObject focus, String phase, long start, long length) {
        put(focus, "phase", phase);
        put(focus, "start", start);
        put(focus, "end", start + length);
    }

    private void recordFocus(JSONObject focus, long time, long now) {
        long minutes = time / MINUTE;
        if (minutes > 0) put(record(focus.optString("taskId"), "focus", now), "minutes", minutes);
    }

    void test(long at) {
        put(state, "test", at);
    }

    // ---- What the app still has to save to the database ----

    private JSONObject record(String taskId, String type, long now) {
        JSONObject action = new JSONObject();
        put(action, "id", UUID.randomUUID().toString());
        put(action, "uid", uid());
        put(action, "taskId", taskId);
        put(action, "type", type);
        put(action, "at", now);
        array(state, "actions").put(action);
        return action;
    }

    JSONArray actions() {
        return array(state, "actions");
    }

    /** The app has saved these. Its own plan now leaves out what was finished. */
    void acknowledge(Set<String> ids) {
        JSONArray left = new JSONArray();
        Set<String> waiting = new HashSet<>();
        for (JSONObject action : list(state, "actions")) {
            if (ids.contains(action.optString("id"))) continue;
            left.put(action);
            waiting.add(action.optString("taskId"));
        }
        put(state, "actions", left);
        JSONObject done = map("done");
        for (String id : keys(done)) if (!waiting.contains(id)) done.remove(id);
    }

    // ---- JSON ----

    List<JSONObject> tasks() {
        return list(plan, "tasks");
    }

    private JSONObject map(String key) {
        JSONObject map = state.optJSONObject(key);
        if (map == null) put(state, key, map = new JSONObject());
        return map;
    }

    private static JSONArray array(JSONObject from, String key) {
        JSONArray array = from.optJSONArray(key);
        if (array == null) put(from, key, array = new JSONArray());
        return array;
    }

    private static List<JSONObject> list(JSONObject from, String key) {
        List<JSONObject> items = new ArrayList<>();
        JSONArray array = from.optJSONArray(key);
        for (int i = 0; array != null && i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i);
            if (item != null) items.add(item);
        }
        return items;
    }

    private static List<String> keys(JSONObject map) {
        List<String> keys = new ArrayList<>();
        for (Iterator<String> it = map.keys(); it.hasNext(); ) keys.add(it.next());
        return keys;
    }

    /** Milliseconds, or local time such as 2026-12-28T08:00 in the phone's current timezone. */
    static long time(Object value) {
        if (value instanceof Number) return ((Number) value).longValue();
        if (!(value instanceof String)) return 0;
        String[] parts = ((String) value).split("[-T:]");
        if (parts.length != 5) return 0;
        try {
            Calendar calendar = Calendar.getInstance();
            calendar.clear();
            calendar.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]) - 1, Integer.parseInt(parts[2]), Integer.parseInt(parts[3]), Integer.parseInt(parts[4]));
            return calendar.getTimeInMillis();
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static void put(JSONObject object, String key, Object value) {
        try {
            object.put(key, value);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }

    private static JSONObject parse(String json) {
        try {
            return json == null ? new JSONObject() : new JSONObject(json);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }
}
