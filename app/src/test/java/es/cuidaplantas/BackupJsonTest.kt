package es.cuidaplantas

import es.cuidaplantas.data.BackupJson
import es.cuidaplantas.data.Entry
import es.cuidaplantas.data.EntryType
import es.cuidaplantas.data.Plant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class BackupJsonTest {
    @Test fun roundTrip() {
        val plants = listOf(Plant(1, "Monstera", "Monstera deliciosa", 8, 1000L), Plant(2, "Aloe", "", 14, 2000L))
        val entries = listOf(
            Entry(1, 1, EntryType.FOTO, 5000L, "/data/photos/a.jpg", "¿Hojas marrones?", "Falta humedad."),
            Entry(2, 1, EntryType.RIEGO, 6000L),
        )
        val json = BackupJson.build(plants, entries) { "photos/" + it.substringAfterLast('/') }
        assertFalse(json.contains("api"))
        val (p, e) = BackupJson.parse(json) { "/new/" + it.substringAfterLast('/') }
        assertEquals(plants, p)
        assertEquals("/new/a.jpg", e[0].photoPath)
        assertEquals("Falta humedad.", e[0].answer)
        assertNull(e[1].photoPath)
        assertNull(e[1].question)
        assertEquals(EntryType.RIEGO, e[1].type)
    }
}
