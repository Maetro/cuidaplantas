package es.cuidaplantas

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.*
import es.cuidaplantas.data.AppDb
import es.cuidaplantas.data.EntryType
import es.cuidaplantas.data.Settings
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.Duration
import java.util.concurrent.TimeUnit

class ReminderWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        if (!Settings(applicationContext).remindersOn) return Result.success()
        val dao = AppDb.get(applicationContext).dao()
        val today = LocalDate.now()
        val entries = dao.allEntriesOnce()
        val due = dao.plantsOnce().filter { plant ->
            val last = entries.filter { it.plantId == plant.id && it.type == EntryType.RIEGO }.maxOfOrNull { it.date } ?: plant.createdAt
            val next = WateringSchedule.nextWatering(toDate(last), plant.intervalDays, today)
            WateringSchedule.isDue(WateringSchedule.daysUntil(next, today))
        }
        if (due.isNotEmpty()) notify(due.map { it.name })
        return Result.success()
    }

    private fun notify(names: List<String>) {
        val ctx = applicationContext
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        ensureChannel(ctx)
        val open = PendingIntent.getActivity(
            ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val text = if (names.size == 1) "Hoy toca regar: ${names[0]}" else "Hoy toca regar: ${names.joinToString(", ")}"
        val n = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_my_calendar)
            .setContentTitle("Hora de regar")
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(ctx).notify(1, n)
    }

    companion object {
        private const val CHANNEL = "riego"
        private const val WORK = "recordatorio-riego"

        fun toDate(millis: Long): LocalDate = java.time.Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault()).toLocalDate()

        fun ensureChannel(ctx: Context) {
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "Avisos de riego", NotificationManager.IMPORTANCE_DEFAULT))
        }

        /** Revisa una vez al día, sobre las 9:00. */
        fun schedule(ctx: Context) {
            val now = LocalDateTime.now()
            var first = now.toLocalDate().atTime(9, 0)
            if (!first.isAfter(now)) first = first.plusDays(1)
            val delay = Duration.between(now, first).toMinutes()
            val req = PeriodicWorkRequestBuilder<ReminderWorker>(1, TimeUnit.DAYS)
                .setInitialDelay(delay, TimeUnit.MINUTES).build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, req)
        }
    }
}
