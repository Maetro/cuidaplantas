package es.cuidaplantas.data

import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/**
 * Copia de seguridad en un único .zip, pensada para servir también en la app de iOS:
 *   data.json            -> ver [BackupJson]
 *   photos/<archivo>.jpg -> fotos referenciadas desde data.json
 * La clave de la API NO se incluye nunca.
 */
object BackupJson {
    const val VERSION = 1

    fun build(plants: List<Plant>, entries: List<Entry>, photoName: (String) -> String?): String {
        val p = JSONArray()
        for (x in plants) p.put(
            JSONObject().put("id", x.id).put("name", x.name).put("species", x.species)
                .put("intervalDays", x.intervalDays).put("createdAt", x.createdAt)
        )
        val e = JSONArray()
        for (x in entries) {
            val photo = x.photoPath?.let(photoName)
            e.put(
                JSONObject().put("id", x.id).put("plantId", x.plantId).put("type", x.type.name).put("date", x.date)
                    .put("photo", photo ?: JSONObject.NULL)
                    .put("question", x.question ?: JSONObject.NULL)
                    .put("answer", x.answer ?: JSONObject.NULL)
            )
        }
        return JSONObject().put("version", VERSION).put("exportedAt", System.currentTimeMillis())
            .put("plants", p).put("entries", e).toString(2)
    }

    /** [photoPath] convierte el nombre del archivo del zip en la ruta final de la foto. */
    fun parse(json: String, photoPath: (String) -> String?): Pair<List<Plant>, List<Entry>> {
        val root = JSONObject(json)
        require(root.optInt("version", 0) in 1..VERSION) { "Versión de copia no compatible" }
        val plants = root.getJSONArray("plants").let { a ->
            (0 until a.length()).map {
                val o = a.getJSONObject(it)
                Plant(o.getLong("id"), o.getString("name"), o.optString("species", ""), o.optInt("intervalDays", 7).coerceIn(1, 60), o.optLong("createdAt", System.currentTimeMillis()))
            }
        }
        val entries = root.getJSONArray("entries").let { a ->
            (0 until a.length()).map {
                val o = a.getJSONObject(it)
                Entry(
                    o.getLong("id"), o.getLong("plantId"),
                    runCatching { EntryType.valueOf(o.getString("type")) }.getOrDefault(EntryType.NOTA),
                    o.getLong("date"),
                    o.optString("photo", "").takeIf { s -> s.isNotBlank() && !o.isNull("photo") }?.let(photoPath),
                    if (o.isNull("question")) null else o.getString("question"),
                    if (o.isNull("answer")) null else o.getString("answer"),
                )
            }
        }
        return plants to entries
    }
}

object Backup {
    suspend fun export(context: Context, dao: PlantDao, out: Uri): Int {
        val plants = dao.plantsOnce()
        val entries = dao.allEntriesOnce()
        val names = mutableMapOf<String, String>()
        val json = BackupJson.build(plants, entries) { path ->
            if (File(path).exists()) names.getOrPut(path) { "photos/${File(path).name}" } else null
        }
        context.contentResolver.openOutputStream(out)?.use { os ->
            ZipOutputStream(os.buffered()).use { zip ->
                zip.putNextEntry(ZipEntry("data.json")); zip.write(json.toByteArray()); zip.closeEntry()
                for ((path, name) in names) {
                    zip.putNextEntry(ZipEntry(name)); File(path).inputStream().use { it.copyTo(zip) }; zip.closeEntry()
                }
            }
        } ?: error("No se puede escribir el archivo")
        return plants.size
    }

    /** Sustituye todos los datos actuales por los de la copia. Devuelve el número de plantas. */
    suspend fun import(context: Context, dao: PlantDao, input: Uri): Int {
        val dir = File(context.filesDir, "photos-import").apply { deleteRecursively(); mkdirs() }
        var json: String? = null
        context.contentResolver.openInputStream(input)?.use { ins ->
            ZipInputStream(ins.buffered()).use { zip ->
                var e = zip.nextEntry
                while (e != null) {
                    val name = e.name
                    if (name == "data.json") json = zip.readBytes().toString(Charsets.UTF_8)
                    else if (name.startsWith("photos/") && !e.isDirectory) {
                        val f = File(dir, File(name).name) // sin rutas relativas
                        f.outputStream().use { zip.copyTo(it) }
                    }
                    e = zip.nextEntry
                }
            }
        } ?: error("No se puede leer el archivo")
        val (plants, entries) = BackupJson.parse(json ?: error("El archivo no es una copia de CuidaPlantas")) { name ->
            File(dir, File(name).name).takeIf { it.exists() }?.absolutePath
        }
        // Mueve las fotos importadas a su sitio definitivo y cambia los datos.
        val photos = File(context.filesDir, "photos").apply { mkdirs() }
        photos.listFiles()?.forEach { it.delete() }
        val moved = entries.map { en ->
            val src = en.photoPath?.let(::File)
            if (src != null) {
                val dst = File(photos, src.name); src.copyTo(dst, overwrite = true); en.copy(photoPath = dst.absolutePath)
            } else en
        }
        dir.deleteRecursively()
        dao.replaceAll(plants, moved)
        return plants.size
    }
}
