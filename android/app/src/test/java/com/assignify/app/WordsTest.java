package com.assignify.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.ArrayList;
import java.util.List;
import java.util.TimeZone;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

public class WordsTest {

    private static final long DUE = at("2026-12-31T17:00");

    @Before
    public void india() throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"));
    }

    static long at(String local) {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"));
        return ReminderBook.time(local);
    }

    private static String due(String now) {
        return Words.deadline(at(now), DUE, false);
    }

    @Test
    public void plannedReminders() throws Exception {
        assertEquals("Due in 3 days, Thu 31 Dec, 5:00 PM", due("2026-12-28T18:00"));
        assertEquals("Due tomorrow, 5:00 PM", due("2026-12-30T18:00"));
        assertEquals("Due in 6 hours, 5:00 PM", due("2026-12-31T11:00"));
        assertEquals("Due in 1 hour, 5:00 PM", due("2026-12-31T16:00"));
        assertEquals("Due in 30 minutes, 5:00 PM", due("2026-12-31T16:30"));
        assertEquals("Due in 15 minutes, 5:00 PM", due("2026-12-31T16:45"));
        assertEquals("Due now, 5:00 PM", due("2026-12-31T17:00"));
    }

    @Test
    public void lateRemindersSayWhatIsLeft() throws Exception {
        assertEquals("Due in 3 hours, 5:00 PM", due("2026-12-31T13:50"));
        assertEquals("Due in 2 hours 50 minutes, 5:00 PM", due("2026-12-31T14:10"));
        assertEquals("Due in 2 hours 40 minutes, 5:00 PM", due("2026-12-31T14:20"));
        assertEquals("Due in 1 hour 30 minutes, 5:00 PM", due("2026-12-31T15:30"));
        assertEquals("Due in 1 hour, 5:00 PM", due("2026-12-31T15:58"));
        assertEquals("Due in 38 minutes, 5:00 PM", due("2026-12-31T16:22"));
        assertEquals("Due today, 5:00 PM", due("2026-12-31T04:30"));
        assertEquals("Due tomorrow, 5:00 PM", due("2026-12-30T00:05"));
        assertEquals("Due in 2 days, Thu 31 Dec, 5:00 PM", due("2026-12-29T23:59"));
    }

    @Test
    public void overnightIsHoursNotTomorrow() throws Exception {
        long one = at("2027-01-01T01:00");
        assertEquals("Due in 3 hours, 1:00 AM", Words.deadline(at("2026-12-31T22:00"), one, false));
        assertEquals("Due tomorrow, 1:00 AM", Words.deadline(at("2026-12-31T12:00"), one, false));
    }

    @Test
    public void afterTheDeadline() throws Exception {
        assertEquals("Was due at 5:00 PM. Already finished? Tap Done.", due("2026-12-31T18:00"));
        assertEquals("Was due yesterday, 5:00 PM. Already finished? Tap Done.", due("2027-01-01T09:00"));
        assertEquals("Was due Thu 31 Dec, 5:00 PM. Already finished? Tap Done.", due("2027-01-05T09:00"));
    }

    @Test
    public void exams() throws Exception {
        assertEquals("Exam tomorrow, 5:00 PM", Words.deadline(at("2026-12-30T18:00"), DUE, true));
        assertEquals("Exam in 15 minutes, 5:00 PM", Words.deadline(at("2026-12-31T16:45"), DUE, true));
        assertEquals("Exam starts now, 5:00 PM", Words.deadline(DUE, DUE, true));
        assertEquals("Was at 5:00 PM", Words.deadline(at("2026-12-31T19:00"), DUE, true));
    }

    @Test
    public void dueInTheWidget() throws Exception {
        assertEquals("Today, 5:00 PM", Words.due(at("2026-12-31T09:00"), DUE));
        assertEquals("Tomorrow, 5:00 PM", Words.due(at("2026-12-30T23:59"), DUE));
        assertEquals("Thu 31 Dec, 5:00 PM", Words.due(at("2026-12-29T09:00"), DUE));
        assertEquals("Yesterday, 5:00 PM", Words.due(at("2027-01-01T09:00"), DUE));
    }

    @Test
    public void weeklyReview() throws Exception {
        assertEquals("6 done this week, 5 on time", Words.week(6, 5, "Maths, Tuesday")[0]);
        assertEquals("Next up: Maths, Tuesday.", Words.week(6, 5, "Maths, Tuesday")[1]);
        assertEquals("3 done this week, all on time", Words.week(3, 3, null)[0]);
        assertEquals("2 done this week", Words.week(2, 0, null)[0]);
        assertEquals("Your week ahead", Words.week(0, 0, "Maths, Tuesday")[0]);
        assertEquals("Nothing else is waiting. Enjoy your evening.", Words.week(2, 0, null)[1]);
    }

    @Test
    public void daysIgnoreClockChanges() throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"));
        long before = ReminderBook.time("2026-03-07T23:30"); // clocks change on 8 March
        assertEquals(1, Words.daysBetween(before, ReminderBook.time("2026-03-08T00:30")));
        assertEquals(2, Words.daysBetween(before, ReminderBook.time("2026-03-09T23:30")));
        assertEquals(-1, Words.daysBetween(before, ReminderBook.time("2026-03-06T00:10")));
    }

    private static JSONObject task(String title, String deadline) throws Exception {
        return new JSONObject().put("title", title).put("deadline", at(deadline));
    }

    @Test
    public void summaries() throws Exception {
        long now = at("2026-12-28T08:00");
        List<JSONObject> tasks = new ArrayList<>();
        assertNull(Words.summary(now, tasks));
        tasks.add(task("DSA record", "2026-12-28T17:00"));
        assertEquals("1 due today", Words.summary(now, tasks).title);
        assertEquals("DSA record, 5:00 PM", Words.summary(now, tasks).text);
        tasks.add(task("Essay", "2026-12-28T23:59"));
        tasks.add(task("Lab", "2026-12-27T17:00"));
        Words.Summary summary = Words.summary(now, tasks);
        assertEquals("2 due today, 1 overdue", summary.title);
        assertEquals("DSA record, 5:00 PM and 2 more", summary.text);
        assertEquals("[DSA record, 5:00 PM, Essay, 11:59 PM, Lab, overdue]", summary.lines.toString());
        for (int i = 0; i < 4; i++) tasks.add(task("More " + i, "2026-12-26T17:00"));
        assertEquals("and 2 more", Words.summary(now, tasks).lines.get(5));
        assertEquals(6, Words.summary(now, tasks).lines.size());
    }
}
