package es.cuidaplantas.data

import android.content.Context

class Settings(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    // La clave vive en su propio archivo, excluido de la copia de seguridad de Android (ver res/xml/backup_rules.xml).
    private val secrets = context.getSharedPreferences("secrets", Context.MODE_PRIVATE)

    var apiKey: String
        get() = secrets.getString("api_key", "") ?: ""
        set(v) = secrets.edit().putString("api_key", v.trim()).apply()

    var model: String
        get() = prefs.getString("model", ClaudeClient.DEFAULT_MODEL) ?: ClaudeClient.DEFAULT_MODEL
        set(v) = prefs.edit().putString("model", v.trim().ifBlank { ClaudeClient.DEFAULT_MODEL }).apply()

    var remindersOn: Boolean
        get() = prefs.getBoolean("reminders", true)
        set(v) = prefs.edit().putBoolean("reminders", v).apply()
}
