package com.assignify.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import com.assignify.app.ReminderBook.Due;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

public class ReminderBookTest {

    private static final long NOW = WordsTest.at("2026-12-27T10:00");
    private static final long MINUTE = ReminderBook.MINUTE;
    private static final long HOUR = ReminderBook.HOUR;
    private static final Set<String> NONE = Collections.emptySet();

    private ReminderBook book;

    @Before
    public void empty() throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"));
        book = new ReminderBook(null, null);
    }

    private static JSONObject task(String id, long deadline, Object... times) throws Exception {
        return new JSONObject().put("id", id).put("title", id).put("deadline", deadline).put("times", new JSONArray(Arrays.asList(times)));
    }

    private static JSONObject plan(long madeAt, JSONObject... tasks) throws Exception {
        return new JSONObject().put("uid", "u").put("madeAt", madeAt).put("tasks", new JSONArray(Arrays.asList(tasks))).put("notes", new JSONArray());
    }

    private static Set<String> set(String... ids) {
        return new HashSet<>(Arrays.asList(ids));
    }

    private static String ids(List<Due> due) {
        StringBuilder ids = new StringBuilder();
        for (Due item : due) ids.append(item.type.equals(ReminderBook.TASK) ? item.id() : item.type).append(' ');
        return ids.toString().trim();
    }

    /** What a restart of the phone leaves. */
    private void restart() {
        book = new ReminderBook(book.plan(), book.state());
    }

    @Test
    public void showsEachReminderOnce() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 3 * HOUR, NOW + HOUR, NOW + 2 * HOUR)), true, NONE, NOW);
        assertEquals(Arrays.asList(NOW + HOUR, NOW + 2 * HOUR), book.upcoming(NOW, 50));
        assertEquals("", ids(book.takeDue(NOW + HOUR - 1)));
        assertEquals("a", ids(book.takeDue(NOW + HOUR)));
        restart();
        assertEquals("", ids(book.takeDue(NOW + HOUR + 1)));
        assertEquals(Collections.singletonList(NOW + 2 * HOUR), book.upcoming(NOW + HOUR, 50));
        assertEquals("a", ids(book.takeDue(NOW + 2 * HOUR + 5000)));
    }

    @Test
    public void afterAGapOnlyTheNewestPerTask() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 9 * HOUR, NOW + HOUR, NOW + 2 * HOUR, NOW + 8 * HOUR), task("b", NOW + 9 * HOUR, NOW + 3 * HOUR)), true, NONE, NOW);
        restart();
        List<Due> due = book.takeDue(NOW + 5 * HOUR);
        assertEquals("a b", ids(due));
        assertEquals(NOW + 2 * HOUR, due.get(0).at);
    }

    @Test
    public void wakesForAtMostFiftyDifferentTimes() throws Exception {
        Object[] times = new Object[80];
        for (int i = 0; i < 80; i++) times[i] = NOW + (i + 1) * MINUTE;
        book.replace(plan(NOW, task("a", NOW + 9 * HOUR, times), task("b", NOW + 9 * HOUR, times)), true, NONE, NOW);
        List<Long> next = book.upcoming(NOW, 50);
        assertEquals(50, next.size());
        assertEquals(NOW + 50 * MINUTE, (long) next.get(49));
        assertEquals("a b", ids(book.takeDue(NOW + 50 * MINUTE)));
        assertEquals(NOW + 51 * MINUTE, (long) book.upcoming(NOW + 50 * MINUTE, 50).get(0));
    }

    @Test
    public void doneStopsTheTaskUntilUndo() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 3 * HOUR, NOW + HOUR), task("b", NOW + 3 * HOUR, NOW + HOUR)), true, NONE, NOW);
        assertTrue(book.markDone("a", NOW + 1));
        assertFalse("a second tap does nothing", book.markDone("a", NOW + 2));
        assertFalse(book.markDone("unknown", NOW + 2));
        assertEquals(1, book.actions().length());
        restart();
        assertEquals("b", ids(book.takeDue(NOW + HOUR)));

        assertTrue(book.undoDone("a", NOW + HOUR));
        assertFalse(book.undoDone("a", NOW + HOUR));
        assertEquals("done", book.actions().getJSONObject(0).getString("type"));
        assertEquals("undo", book.actions().getJSONObject(1).getString("type"));
        assertEquals("u", book.actions().getJSONObject(1).getString("uid"));
    }

    @Test
    public void doneHoldsUntilTheAppHasSavedIt() throws Exception {
        JSONObject a = task("a", NOW + 3 * HOUR, NOW + HOUR);
        book.replace(plan(NOW, a), true, NONE, NOW);
        book.markDone("a", NOW + 1);
        // The app hasn't read the action yet, so its plan still has the task
        book.replace(plan(NOW + 2, task("a", NOW + 3 * HOUR, NOW + HOUR)), true, NONE, NOW + 2);
        assertTrue(book.upcoming(NOW + 2, 50).isEmpty());
        // Now it has
        book.replace(plan(NOW + 3), true, NONE, NOW + 3);
        book.acknowledge(set(book.actions().getJSONObject(0).getString("id")));
        assertEquals(0, book.actions().length());
        // Reopened in the app: reminders are back
        book.replace(plan(NOW + 4, task("a", NOW + 3 * HOUR, NOW + HOUR)), true, NONE, NOW + 4);
        assertEquals(1, book.upcoming(NOW + 4, 50).size());
    }

    @Test
    public void savingOneTaskDoesNotReleaseAnother() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 3 * HOUR, NOW + HOUR), task("b", NOW + 3 * HOUR, NOW + 2 * HOUR)), true, NONE, NOW);
        book.markDone("a", NOW + 1);
        book.markDone("b", NOW + 1);
        book.acknowledge(set(book.actions().getJSONObject(0).getString("id")));
        assertEquals("b is still waiting for the app", Collections.singletonList(NOW + HOUR), book.upcoming(NOW + 2, 50));
    }

    @Test
    public void anUndoAfterTheAppSavedDoneIsKept() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 3 * HOUR, NOW + HOUR)), true, NONE, NOW);
        book.markDone("a", NOW + 1);
        String done = book.actions().getJSONObject(0).getString("id");
        book.undoDone("a", NOW + 2);
        book.acknowledge(set(done));
        assertEquals("undo", book.actions().getJSONObject(0).getString("type"));
        assertEquals(1, book.upcoming(NOW + 3, 50).size());
    }

    @Test
    public void snooze() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 3 * HOUR, NOW + HOUR)), true, NONE, NOW);
        assertEquals("a", ids(book.takeDue(NOW + HOUR)));
        assertTrue(book.snooze("a", NOW + 2 * HOUR));
        restart();
        // A new plan doesn't forget it
        book.replace(plan(NOW + HOUR + 1, task("a", NOW + 3 * HOUR)), true, NONE, NOW + HOUR + 1);
        assertEquals(Collections.singletonList(NOW + 2 * HOUR), book.upcoming(NOW + HOUR + 1, 50));
        assertEquals("a", ids(book.takeDue(NOW + 2 * HOUR)));
        assertTrue(book.upcoming(NOW + 2 * HOUR, 50).isEmpty());
        // Finishing or deleting the task silences it, and undo brings it back
        book.snooze("a", NOW + 4 * HOUR);
        book.markDone("a", NOW + 3 * HOUR);
        assertTrue(book.upcoming(NOW + 3 * HOUR, 50).isEmpty());
        book.undoDone("a", NOW + 3 * HOUR);
        assertEquals(Collections.singletonList(NOW + 4 * HOUR), book.upcoming(NOW + 3 * HOUR, 50));
        book.replace(plan(NOW + 3 * HOUR), true, NONE, NOW + 3 * HOUR);
        assertTrue(book.upcoming(NOW + 3 * HOUR, 50).isEmpty());
    }

    @Test
    public void anIncompleteListRemovesOnlyWhatTheAppKnows() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 9 * HOUR, NOW + HOUR), task("b", NOW + 9 * HOUR, NOW + 2 * HOUR), task("c", NOW + 9 * HOUR, NOW + 3 * HOUR)), true, NONE, NOW);
        book.replace(plan(NOW + 1, task("a", NOW + 9 * HOUR, NOW + 4 * HOUR)), false, set("a", "b"), NOW + 1);
        assertEquals("a changed, b was finished, c is only missing", Arrays.asList(NOW + 3 * HOUR, NOW + 4 * HOUR), book.upcoming(NOW + 1, 50));
        book.replace(plan(NOW + 2, task("a", NOW + 9 * HOUR, NOW + 4 * HOUR)), true, NONE, NOW + 2);
        assertEquals(Collections.singletonList(NOW + 4 * HOUR), book.upcoming(NOW + 2, 50));
    }

    @Test
    public void aReminderIsNotLostWhenAPlanArrivesAtTheSameMoment() throws Exception {
        long at = NOW + HOUR;
        // Planned just after the time, but the alarm hasn't been handled yet
        book.replace(plan(NOW, task("a", at + HOUR, at)), true, NONE, NOW);
        assertEquals("a", ids(book.replace(plan(at + 30, task("a", at + HOUR)), true, NONE, at + 60)));
        assertEquals("", ids(book.takeDue(at + 90)));
        // Planned just before the time, arriving just after it
        empty();
        assertEquals("a", ids(book.replace(plan(at - 30, task("a", at + HOUR, at)), true, NONE, at + 30)));
        assertEquals("", ids(book.takeDue(at + 60)));
        // The same when both plans have it: shown once
        empty();
        book.replace(plan(NOW, task("a", at + HOUR, at)), true, NONE, NOW);
        assertEquals("a", ids(book.replace(plan(at - 30, task("a", at + HOUR, at)), true, NONE, at + 30)));
        // Finished in that moment: not shown
        empty();
        book.replace(plan(NOW, task("a", at + HOUR, at)), true, NONE, NOW);
        assertEquals("", ids(book.replace(plan(at + 30), true, NONE, at + 60)));
    }

    @Test
    public void openingTheAppAfterALongGapDoesNotReplayOldReminders() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 9 * HOUR, NOW + HOUR)), true, NONE, NOW);
        assertEquals("", ids(book.replace(plan(NOW + 3 * HOUR, task("a", NOW + 9 * HOUR)), true, NONE, NOW + 3 * HOUR)));
        assertEquals("", ids(book.takeDue(NOW + 4 * HOUR)));
    }

    @Test
    public void changesToTheClock() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 9 * HOUR, NOW + 2 * HOUR)), true, NONE, NOW);
        // Set a year ahead and back again: the reminder still comes
        book.takeDue(NOW + 365 * ReminderBook.DAY);
        assertEquals("", ids(book.takeDue(NOW + HOUR)));
        assertEquals("a", ids(book.takeDue(NOW + 2 * HOUR)));
        // A correction of a few seconds doesn't repeat it
        assertEquals("", ids(book.takeDue(NOW + 2 * HOUR - 5000)));
        assertEquals("", ids(book.takeDue(NOW + 2 * HOUR + 1000)));
        // A flat battery resets the clock to 1970 until the phone is online
        book.takeDue(0);
        assertEquals("", ids(book.takeDue(NOW + 2 * HOUR + 2000)));
    }

    @Test
    public void wallClockTimesFollowTheTimezone() throws Exception {
        JSONObject note = new JSONObject().put("id", "summary:1").put("type", "summary").put("at", "2026-12-28T08:00").put("until", "2026-12-28T14:00");
        JSONObject next = plan(NOW, task("a", NOW + 20 * HOUR, "2026-12-27T18:00"));
        next.getJSONArray("notes").put(note);
        book.replace(next, true, NONE, NOW);
        long india = book.upcoming(NOW, 50).get(1);
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Dubai"));
        assertEquals(india + 90 * MINUTE, (long) book.upcoming(NOW, 50).get(1));
        // Far to the west, 6 PM is after the deadline, so that one is dropped
        TimeZone.setDefault(TimeZone.getTimeZone("Pacific/Honolulu"));
        assertEquals(1, book.upcoming(NOW, 50).size());
    }

    @Test
    public void aMissedSummaryIsShownOnlyWhileItIsUseful() throws Exception {
        JSONObject note = new JSONObject().put("id", "summary:1").put("type", "summary").put("at", NOW + HOUR).put("until", NOW + 7 * HOUR);
        JSONObject next = plan(NOW);
        next.getJSONArray("notes").put(note);
        book.replace(next, true, NONE, NOW);
        String plan = book.plan(), state = book.state();
        assertEquals("summary", ids(book.takeDue(NOW + 6 * HOUR)));
        assertEquals("", ids(new ReminderBook(plan, state).takeDue(NOW + 8 * HOUR)));
    }

    @Test
    public void theWeeklyReviewCountsWhatWasFinishedFromNotifications() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 3 * HOUR), task("b", NOW - 2 * HOUR), task("c", NOW + 3 * HOUR)), true, NONE, NOW);
        assertEquals(0, book.finishedSince()[0]);
        book.markDone("a", NOW + 1);
        book.markDone("b", NOW + 1);
        assertEquals(2, book.finishedSince()[0]);
        assertEquals("b was late", 1, book.finishedSince()[1]);
        JSONArray next = new JSONArray(Arrays.asList(new JSONObject().put("id", "a"), new JSONObject().put("id", "c")));
        assertEquals("c", book.firstOpen(next).getString("id"));
        book.markDone("c", NOW + 1);
        assertEquals(null, book.firstOpen(next));
    }

    private JSONObject lastAction() throws Exception {
        return book.actions().getJSONObject(book.actions().length() - 1);
    }

    @Test
    public void focusRunsThenBreaksThenEnds() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 9 * HOUR)), true, NONE, NOW);
        assertFalse(book.startFocus("unknown", NOW));
        assertTrue(book.startFocus("a", NOW));
        restart();
        assertEquals(Collections.singletonList(NOW + 25 * MINUTE), book.upcoming(NOW, 50));
        assertEquals("", ids(book.takeDue(NOW + 24 * MINUTE)));
        assertEquals("focusDone", ids(book.takeDue(NOW + 25 * MINUTE)));
        assertEquals("focus", lastAction().getString("type"));
        assertEquals(25, lastAction().getInt("minutes"));
        assertEquals("break", book.focus().getString("phase"));
        restart();
        assertEquals("breakDone", ids(book.takeDue(NOW + 30 * MINUTE)));
        assertEquals(null, book.focus());
        assertEquals(1, book.actions().length());
        assertTrue(book.upcoming(NOW + 30 * MINUTE, 50).isEmpty());
    }

    @Test
    public void stoppingEarlyCountsTheMinutesSoFar() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 9 * HOUR), task("b", NOW + 9 * HOUR)), true, NONE, NOW);
        book.startFocus("a", NOW);
        assertTrue(book.stopFocus(NOW + 12 * MINUTE + 30_000));
        assertEquals(12, lastAction().getInt("minutes"));
        assertFalse(book.stopFocus(NOW + 13 * MINUTE));
        book.startFocus("a", NOW);
        book.stopFocus(NOW + 30_000);
        assertEquals("under a minute is nothing", 1, book.actions().length());
        // Starting on another task ends the first
        book.startFocus("a", NOW);
        book.startFocus("b", NOW + 5 * MINUTE);
        assertEquals(5, lastAction().getInt("minutes"));
        assertEquals("a", lastAction().getString("taskId"));
        // The break itself doesn't count
        book.takeDue(NOW + 31 * MINUTE);
        int before = book.actions().length();
        book.stopFocus(NOW + 32 * MINUTE);
        assertEquals(before, book.actions().length());
    }

    @Test
    public void focusSurvivesThePhoneBeingOff() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 9 * HOUR)), true, NONE, NOW);
        book.startFocus("a", NOW);
        restart();
        assertEquals("focusDone", ids(book.takeDue(NOW + 2 * HOUR)));
        assertEquals(25, lastAction().getInt("minutes"));
        assertEquals("the break is over too", null, book.focus());
        // A new plan doesn't stop a running timer
        book.startFocus("a", NOW + 3 * HOUR);
        book.replace(plan(NOW + 3 * HOUR + 1, task("a", NOW + 9 * HOUR)), true, NONE, NOW + 3 * HOUR + 1);
        assertEquals("focus", book.focus().getString("phase"));
    }

    @Test
    public void anotherAccountStartsClean() throws Exception {
        book.replace(plan(NOW, task("a", NOW + 9 * HOUR, NOW + HOUR)), true, NONE, NOW);
        book.markDone("a", NOW + 1);
        book.replace(plan(NOW + 2, task("x", NOW + 9 * HOUR, NOW + 2 * HOUR)).put("uid", "v"), false, NONE, NOW + 2);
        assertEquals(0, book.actions().length());
        assertEquals(Collections.singletonList(NOW + 2 * HOUR), book.upcoming(NOW + 2, 50));
    }

    @Test
    public void testReminder() throws Exception {
        book.replace(plan(NOW), true, NONE, NOW);
        book.test(NOW + 10_000);
        assertEquals(Collections.singletonList(NOW + 10_000), book.upcoming(NOW, 50));
        assertEquals("test", ids(book.takeDue(NOW + 10_000)));
        assertEquals("", ids(book.takeDue(NOW + 20_000)));
    }

    @Test
    public void damagedFilesDoNotCrash() throws Exception {
        book = new ReminderBook("{broken", "[]");
        assertEquals("", ids(book.takeDue(NOW)));
        book = new ReminderBook("{\"tasks\":[null,5,{\"id\":\"a\"}],\"notes\":[{}]}", "{\"done\":7}");
        assertTrue(book.upcoming(NOW, 50).isEmpty());
        assertFalse(book.snooze("b", NOW));
    }
}
