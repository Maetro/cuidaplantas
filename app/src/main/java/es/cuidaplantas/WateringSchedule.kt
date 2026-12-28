package es.cuidaplantas

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.max
import kotlin.math.roundToInt

/** Estaciones del hemisferio norte. En invierno se riega menos y en verano más. */
enum class Season(val label: String, val factor: Double, val hint: String) {
    PRIMAVERA("primavera", 1.0, "Riego normal."),
    VERANO("verano", 0.7, "Hace calor: se riega más a menudo."),
    OTONO("otoño", 1.0, "Riego normal."),
    INVIERNO("invierno", 1.5, "Hace frío: se riega menos.");

    companion object {
        fun of(date: LocalDate): Season = when (date.monthValue) {
            3, 4, 5 -> PRIMAVERA
            6, 7, 8 -> VERANO
            9, 10, 11 -> OTONO
            else -> INVIERNO
        }
    }
}

object WateringSchedule {
    /** Días entre riegos para la estación de [date], a partir del intervalo base (primavera/otoño). */
    fun effectiveInterval(baseDays: Int, date: LocalDate): Int =
        max(1, (baseDays * Season.of(date).factor).roundToInt())

    fun nextWatering(lastWatered: LocalDate, baseDays: Int, today: LocalDate): LocalDate =
        lastWatered.plusDays(effectiveInterval(baseDays, today).toLong())

    fun daysUntil(next: LocalDate, today: LocalDate): Long = ChronoUnit.DAYS.between(today, next)

    fun label(days: Long): String = when {
        days < -1 -> "Hace ${-days} días"
        days == -1L -> "Desde ayer"
        days == 0L -> "Hoy"
        days == 1L -> "Mañana"
        else -> "En $days días"
    }

    fun isDue(days: Long) = days <= 0
}
