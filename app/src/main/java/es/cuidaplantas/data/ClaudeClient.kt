package es.cuidaplantas.data

import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** Una planta ya registrada, con su última foto y notas, para que la IA pueda reconocerla. */
data class Candidate(val id: Long, val name: String, val species: String, val photoPath: String?, val history: String)

data class Analysis(
    val plantId: Long?,
    val isPlant: Boolean,
    val species: String,
    val suggestedName: String,
    val intervalDays: Int?,
    val answer: String,
)

class ClaudeException(message: String) : Exception(message)

class ClaudeClient(private val apiKey: String, private val model: String = DEFAULT_MODEL) {

    private val http = OkHttpClient.Builder()
        .callTimeout(90, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .build()

    suspend fun analyze(photoPath: String?, question: String, candidates: List<Candidate>, identify: Boolean): Analysis =
        withContext(Dispatchers.IO) {
            val content = JSONArray()
            for (c in candidates) {
                val bytes = c.photoPath?.let { Photos.jpegForApi(it, 512) }
                content.put(text("Planta registrada id=${c.id}, nombre \"${c.name}\"" +
                    (if (c.species.isNotBlank()) ", especie ${c.species}" else "") +
                    (if (c.history.isNotBlank()) ". Historial reciente:\n${c.history}" else "") +
                    (if (bytes != null) ". Su última foto:" else ". (Sin foto.)")))
                if (bytes != null) content.put(image(bytes))
            }
            val photoBytes = photoPath?.let { Photos.jpegForApi(it) }
            content.put(text(if (photoBytes != null) "Foto nueva que acaba de hacer el usuario:" else "El usuario no ha enviado foto."))
            if (photoBytes != null) content.put(image(photoBytes))
            content.put(text("Pregunta del usuario: " + question.ifBlank { "(ninguna, solo quiere revisar la planta)" }))

            val body = JSONObject()
                .put("model", model)
                .put("max_tokens", 1024)
                .put("system", systemPrompt(identify))
                .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", content)))

            val request = Request.Builder()
                .url("https://api.anthropic.com/v1/messages")
                .header("x-api-key", apiKey)
                .header("anthropic-version", "2023-06-01")
                .post(body.toString().toRequestBody("application/json".toMediaType()))
                .build()

            val response = try {
                http.newCall(request).execute()
            } catch (e: java.io.IOException) {
                throw ClaudeException("No hay conexión con internet.")
            }
            response.use {
                val raw = it.body?.string().orEmpty()
                if (!it.isSuccessful) {
                    throw ClaudeException(
                        when (it.code) {
                            401 -> "La clave de Claude no es correcta. Revísala en Ajustes."
                            429 -> "Demasiadas consultas seguidas. Espera un momento."
                            else -> "Error de Claude (${it.code})."
                        }
                    )
                }
                parseAnalysis(extractText(raw))
            }
        }

    private fun text(t: String) = JSONObject().put("type", "text").put("text", t)

    private fun image(jpeg: ByteArray) = JSONObject().put("type", "image").put(
        "source",
        JSONObject().put("type", "base64").put("media_type", "image/jpeg")
            .put("data", Base64.encodeToString(jpeg, Base64.NO_WRAP)),
    )

    companion object {
        const val DEFAULT_MODEL = "claude-sonnet-5-6"

        fun systemPrompt(identify: Boolean) = """
Eres un jardinero experto y paciente que ayuda a una persona mayor a cuidar las plantas de su casa.
Responde siempre en español, con frases cortas y palabras sencillas, sin tecnicismos ni formato (sin Markdown, sin listas con símbolos).
${if (identify) "Si te muestro plantas registradas, compara la foto nueva con ellas y di cuál es. Si no se parece a ninguna, plant_id debe ser null."
else "La foto es de la planta registrada que se indica; plant_id es ese id."}
Si algo es grave (plaga, podredumbre), dilo con claridad pero con calma.
Contesta SOLO con un objeto JSON, sin texto antes ni después, con estos campos:
{"plant_id": número o null, "is_plant": true/false, "species": "nombre común y científico si lo sabes", "suggested_name": "nombre corto y cariñoso, por ejemplo Monstera", "watering_interval_days": número de días entre riegos en primavera u otoño, "answer": "respuesta a la pregunta y estado de la planta, máximo 5 frases"}
""".trimIndent()

        fun extractText(raw: String): String {
            val content = JSONObject(raw).getJSONArray("content")
            return buildString {
                for (i in 0 until content.length()) {
                    val block = content.getJSONObject(i)
                    if (block.optString("type") == "text") append(block.getString("text"))
                }
            }
        }

        fun parseAnalysis(text: String): Analysis {
            val start = text.indexOf('{')
            val end = text.lastIndexOf('}')
            if (start < 0 || end <= start) return Analysis(null, true, "", "", null, text.trim())
            val json = try {
                JSONObject(text.substring(start, end + 1))
            } catch (e: org.json.JSONException) {
                return Analysis(null, true, "", "", null, text.trim())
            }
            return Analysis(
                plantId = if (json.isNull("plant_id")) null else json.optLong("plant_id", -1).takeIf { it >= 0 },
                isPlant = json.optBoolean("is_plant", true),
                species = json.optString("species", ""),
                suggestedName = json.optString("suggested_name", ""),
                intervalDays = json.optInt("watering_interval_days", 0).takeIf { it in 1..60 },
                answer = json.optString("answer", "").trim(),
            )
        }
    }
}
