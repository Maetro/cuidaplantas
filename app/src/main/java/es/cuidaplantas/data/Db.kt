package es.cuidaplantas.data

import android.content.Context
import androidx.room.*
import kotlinx.coroutines.flow.Flow

enum class EntryType { FOTO, PREGUNTA, RIEGO, NOTA }

@Entity(tableName = "plants")
data class Plant(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val species: String = "",
    /** Días entre riegos en primavera/otoño. Se ajusta según la estación. */
    val intervalDays: Int = 7,
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(
    tableName = "entries",
    foreignKeys = [ForeignKey(Plant::class, ["id"], ["plantId"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("plantId")],
)
data class Entry(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val plantId: Long,
    val type: EntryType,
    val date: Long = System.currentTimeMillis(),
    val photoPath: String? = null,
    val question: String? = null,
    val answer: String? = null,
)

class Converters {
    @TypeConverter fun fromType(t: EntryType): String = t.name
    @TypeConverter fun toType(s: String): EntryType = EntryType.valueOf(s)
}

@Dao
interface PlantDao {
    @Query("SELECT * FROM plants ORDER BY name COLLATE NOCASE")
    fun plants(): Flow<List<Plant>>

    @Query("SELECT * FROM plants ORDER BY name COLLATE NOCASE")
    suspend fun plantsOnce(): List<Plant>

    @Query("SELECT * FROM plants WHERE id = :id")
    fun plant(id: Long): Flow<Plant?>

    @Query("SELECT * FROM entries ORDER BY date DESC")
    fun allEntries(): Flow<List<Entry>>

    @Query("SELECT * FROM entries ORDER BY date DESC")
    suspend fun allEntriesOnce(): List<Entry>

    @Query("SELECT * FROM entries WHERE plantId = :plantId ORDER BY date DESC")
    fun entries(plantId: Long): Flow<List<Entry>>

    @Query("SELECT * FROM entries WHERE plantId = :plantId ORDER BY date DESC LIMIT :limit")
    suspend fun recentEntries(plantId: Long, limit: Int): List<Entry>

    @Insert suspend fun insert(plant: Plant): Long
    @Update suspend fun update(plant: Plant)
    @Delete suspend fun delete(plant: Plant)
    @Insert suspend fun insert(entry: Entry): Long

    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun insertAll(plants: List<Plant>)
    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun insertAllEntries(entries: List<Entry>)
    @Query("DELETE FROM plants") suspend fun deleteAllPlants()

    @Transaction
    suspend fun replaceAll(plants: List<Plant>, entries: List<Entry>) {
        deleteAllPlants() // borra también el historial (ON DELETE CASCADE)
        insertAll(plants)
        insertAllEntries(entries)
    }
}

@Database(entities = [Plant::class, Entry::class], version = 1, exportSchema = false)
@TypeConverters(Converters::class)
abstract class AppDb : RoomDatabase() {
    abstract fun dao(): PlantDao

    companion object {
        @Volatile private var instance: AppDb? = null
        fun get(context: Context): AppDb = instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(context.applicationContext, AppDb::class.java, "cuidaplantas.db")
                .build().also { instance = it }
        }
    }
}
