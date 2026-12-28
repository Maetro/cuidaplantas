package es.cuidaplantas

import android.app.Application

class CuidaApp : Application() {
    override fun onCreate() {
        super.onCreate()
        ReminderWorker.ensureChannel(this)
        ReminderWorker.schedule(this)
    }
}
