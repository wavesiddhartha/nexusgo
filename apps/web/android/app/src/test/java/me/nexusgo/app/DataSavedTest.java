package me.nexusgo.app;

import static org.junit.Assert.assertEquals;

import java.util.Calendar;
import java.util.TimeZone;

import org.junit.Test;

public class DataSavedTest {
    private static final TimeZone KTM = TimeZone.getTimeZone("Asia/Kathmandu");

    private static long at(int y, int mo, int d, int h, int mi) {
        Calendar c = Calendar.getInstance(KTM);
        c.clear();
        c.set(y, mo - 1, d, h, mi);
        return c.getTimeInMillis();
    }

    @Test public void countsSentReceivedAndSkipsSeparately() {
        DataSaved d = new DataSaved(KTM);
        long now = at(2026, 12, 9, 18, 0);
        d.addSent(100, now);
        d.addReceived(50, now);
        d.addSkipped(1000, now);
        d.addSent(-5, now); // ignored
        assertEquals(100, d.thisMonth(now).sent);
        assertEquals(50, d.thisMonth(now).received);
        assertEquals(1000, d.thisMonth(now).skipped);
        assertEquals(1150, d.allTime());
    }

    @Test public void newMonthStartsAtZeroOnTheFirstInLocalTimeAndKeepsHistory() {
        DataSaved d = new DataSaved(KTM);
        d.addSent(10, at(2026, 11, 30, 23, 59));
        long first = at(2026, 12, 1, 0, 1);
        assertEquals(0, d.thisMonth(first).total());
        d.addReceived(7, first);
        assertEquals(7, d.thisMonth(first).total());
        assertEquals(17, d.allTime());
        assertEquals(2, d.months.size());
        assertEquals("2026-11", d.monthKey(at(2026, 11, 30, 23, 59)));
    }

    @Test public void manualResetZeroesThisMonthAndAllTimeButKeepsOlderMonths() {
        DataSaved d = new DataSaved(KTM);
        d.addSent(10, at(2026, 11, 5, 10, 0));
        long now = at(2026, 12, 9, 10, 0);
        d.addSent(20, now);
        d.reset(now);
        assertEquals(0, d.thisMonth(now).total());
        assertEquals(0, d.allTime());
        assertEquals(10, d.months.get("2026-11").sent);
        d.addSkipped(5, now);
        assertEquals(5, d.allTime());
    }

    @Test public void survivesARoundTripAndDamage() {
        DataSaved d = new DataSaved(KTM);
        long now = at(2026, 12, 9, 10, 0);
        d.addSent(3, now); d.addReceived(4, now); d.addSkipped(5, now);
        DataSaved e = new DataSaved(KTM);
        e.load(d.toJson().toString());
        assertEquals(12, e.allTime());
        assertEquals(5, e.thisMonth(now).skipped);
        e.load("{broken");
        assertEquals(0, e.thisMonth(now).total());
        e.load(null);
        assertEquals(0, e.allTime());
    }

    @Test public void historyIsCapped() {
        DataSaved d = new DataSaved(KTM);
        for (int i = 0; i < 50; i++) d.addSent(1, at(2020 + i / 12, i % 12 + 1, 2, 0, 0));
        assertEquals(DataSaved.KEEP_MONTHS, d.months.size());
        assertEquals(50, d.allTime());
    }
}
