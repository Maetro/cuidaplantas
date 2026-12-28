package es.cuidaplantas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class WateringScheduleTest {
    @Test fun seasons() {
        assertEquals(Season.INVIERNO, Season.of(LocalDate.of(2026, 12, 28)))
        assertEquals(Season.INVIERNO, Season.of(LocalDate.of(2026, 2, 1)))
        assertEquals(Season.PRIMAVERA, Season.of(LocalDate.of(2026, 4, 10)))
        assertEquals(Season.VERANO, Season.of(LocalDate.of(2026, 7, 1)))
        assertEquals(Season.OTONO, Season.of(LocalDate.of(2026, 10, 1)))
    }

    @Test fun intervalDependsOnSeason() {
        assertEquals(7, WateringSchedule.effectiveInterval(7, LocalDate.of(2026, 4, 1)))
        assertEquals(5, WateringSchedule.effectiveInterval(7, LocalDate.of(2026, 7, 1)))
        assertEquals(11, WateringSchedule.effectiveInterval(7, LocalDate.of(2026, 1, 1)))
        assertEquals(1, WateringSchedule.effectiveInterval(1, LocalDate.of(2026, 7, 1)))
    }

    @Test fun nextWateringAndLabels() {
        val today = LocalDate.of(2026, 12, 28)
        val next = WateringSchedule.nextWatering(LocalDate.of(2026, 12, 20), 7, today)
        assertEquals(LocalDate.of(2026, 12, 31), next)
        assertEquals(3, WateringSchedule.daysUntil(next, today))
        assertEquals("En 3 días", WateringSchedule.label(3))
        assertEquals("Hoy", WateringSchedule.label(0))
        assertEquals("Mañana", WateringSchedule.label(1))
        assertEquals("Hace 4 días", WateringSchedule.label(-4))
        assertTrue(WateringSchedule.isDue(-2))
        assertFalse(WateringSchedule.isDue(1))
    }
}
