package es.cuidaplantas

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import es.cuidaplantas.data.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import java.time.LocalDate

data class PlantUi(
    val plant: Plant,
    val lastPhoto: String?,
    val lastWatered: LocalDate,
    val nextWatering: LocalDate,
    val daysUntil: Long,
) {
    val due get() = WateringSchedule.isDue(daysUntil)
    val label get() = WateringSchedule.label(daysUntil)
}

sealed interface ConsultState {
    data object Editing : ConsultState
    data object Loading : ConsultState
    data class Done(val analysis: Analysis, val saved: Boolean = false) : ConsultState
    data class Failed(val message: String) : ConsultState
}

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val dao = AppDb.get(app).dao()
    val settings = Settings(app)

    val plants: StateFlow<List<PlantUi>> = combine(dao.plants(), dao.allEntries()) { plants, entries ->
        val today = LocalDate.now()
        plants.map { p ->
            val mine = entries.filter { it.plantId == p.id }
            val lastWatered = ReminderWorker.toDate(mine.filter { it.type == EntryType.RIEGO }.maxOfOrNull { it.date } ?: p.createdAt)
            val next = WateringSchedule.nextWatering(lastWatered, p.intervalDays, today)
            PlantUi(p, mine.firstOrNull { it.photoPath != null }?.photoPath, lastWatered, next, WateringSchedule.daysUntil(next, today))
        }
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    fun plant(id: Long): Flow<PlantUi?> = plants.map { list -> list.firstOrNull { it.plant.id == id } }
    fun entries(id: Long): Flow<List<Entry>> = dao.entries(id)

    fun addPlant(name: String, interval: Int, species: String = "", onDone: (Long) -> Unit = {}) = viewModelScope.launch {
        onDone(dao.insert(Plant(name = name.trim(), species = species, intervalDays = interval)))
    }

    fun updatePlant(p: Plant) = viewModelScope.launch { dao.update(p) }
    fun deletePlant(p: Plant) = viewModelScope.launch { dao.delete(p) }
    fun water(plantId: Long) = viewModelScope.launch { dao.insert(Entry(plantId = plantId, type = EntryType.RIEGO)) }

    // ---- Copia de seguridad ----
    fun exportBackup(uri: Uri, onResult: (String) -> Unit) = viewModelScope.launch(kotlinx.coroutines.Dispatchers.IO) {
        val msg = try { "Copia guardada (${Backup.export(getApplication(), dao, uri)} plantas)." } catch (e: Exception) { "No se pudo guardar la copia." }
        onResult(msg)
    }

    fun importBackup(uri: Uri, onResult: (String) -> Unit) = viewModelScope.launch(kotlinx.coroutines.Dispatchers.IO) {
        val msg = try { "Copia recuperada (${Backup.import(getApplication(), dao, uri)} plantas)." } catch (e: Exception) { "No se pudo leer esa copia." }
        onResult(msg)
    }

    // ---- Consulta: foto + pregunta a Claude ----
    private val _photo = MutableStateFlow<String?>(null)
    val photo: StateFlow<String?> = _photo
    val question = MutableStateFlow("")
    private val _consult = MutableStateFlow<ConsultState>(ConsultState.Editing)
    val consult: StateFlow<ConsultState> = _consult

    fun resetConsult() {
        _photo.value = null
        question.value = ""
        _consult.value = ConsultState.Editing
    }

    fun setPhoto(uri: Uri) = viewModelScope.launch(kotlinx.coroutines.Dispatchers.IO) {
        _photo.value = Photos.save(getApplication(), uri)
    }

    fun ask(plantId: Long?) = viewModelScope.launch {
        val key = settings.apiKey
        if (key.isBlank()) {
            _consult.value = ConsultState.Failed("Falta la clave de Claude. Añádela en Ajustes.")
            return@launch
        }
        _consult.value = ConsultState.Loading
        try {
            val all = dao.plantsOnce()
            val chosen = if (plantId != null) all.filter { it.id == plantId } else all
            val candidates = chosen.map { p ->
                val recent = dao.recentEntries(p.id, 8)
                val history = recent.reversed().joinToString("\n") { e ->
                    "- ${ReminderWorker.toDate(e.date)}: " + when (e.type) {
                        EntryType.RIEGO -> "regada"
                        else -> listOfNotNull(e.question?.takeIf { it.isNotBlank() }?.let { "pregunta: $it" }, e.answer?.let { "respuesta: ${it.take(160)}" }).joinToString("; ").ifBlank { "foto" }
                    }
                }
                Candidate(p.id, p.name, p.species, recent.firstOrNull { it.photoPath != null }?.photoPath, history)
            }
            val result = ClaudeClient(key, settings.model)
                .analyze(_photo.value, question.value, candidates, identify = plantId == null)
            _consult.value = ConsultState.Done(result)
        } catch (e: ClaudeException) {
            _consult.value = ConsultState.Failed(e.message ?: "No he podido consultar a Claude.")
        } catch (e: Exception) {
            _consult.value = ConsultState.Failed("Algo ha ido mal. Inténtalo otra vez.")
        }
    }

    /** Guarda la consulta en el historial de una planta ya registrada. */
    fun saveToPlant(plantId: Long, analysis: Analysis, onDone: () -> Unit) = viewModelScope.launch {
        saveEntry(plantId, analysis)
        onDone()
    }

    /** Crea una planta nueva y guarda en ella la consulta. */
    fun saveAsNewPlant(name: String, interval: Int, analysis: Analysis, onDone: () -> Unit) = viewModelScope.launch {
        val id = dao.insert(Plant(name = name.trim(), species = analysis.species, intervalDays = interval))
        saveEntry(id, analysis)
        onDone()
    }

    private suspend fun saveEntry(plantId: Long, a: Analysis) {
        val q = question.value.trim()
        dao.insert(
            Entry(
                plantId = plantId,
                type = if (_photo.value != null) EntryType.FOTO else EntryType.PREGUNTA,
                photoPath = _photo.value,
                question = q.ifBlank { null },
                answer = a.answer.ifBlank { null },
            )
        )
    }
}
