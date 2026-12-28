package es.cuidaplantas

import es.cuidaplantas.data.ClaudeClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ClaudeParseTest {
    @Test fun parsesJsonWrappedInText() {
        val a = ClaudeClient.parseAnalysis(
            """Aquí va: {"plant_id": 3, "is_plant": true, "species": "Monstera deliciosa", "suggested_name": "Monstera", "watering_interval_days": 8, "answer": "Está sana."} fin"""
        )
        assertEquals(3L, a.plantId)
        assertEquals(8, a.intervalDays)
        assertEquals("Está sana.", a.answer)
    }

    @Test fun nullPlantIdMeansNew() {
        val a = ClaudeClient.parseAnalysis("""{"plant_id": null, "is_plant": true, "answer": "Hola"}""")
        assertNull(a.plantId)
        assertNull(a.intervalDays)
    }

    @Test fun plainTextFallsBackToAnswer() {
        val a = ClaudeClient.parseAnalysis("Riega poco.")
        assertEquals("Riega poco.", a.answer)
        assertTrue(a.isPlant)
    }

    @Test fun extractsTextBlocks() {
        val raw = """{"content":[{"type":"text","text":"{\"answer\":\"ok\"}"}]}"""
        assertEquals("ok", ClaudeClient.parseAnalysis(ClaudeClient.extractText(raw)).answer)
    }
}
