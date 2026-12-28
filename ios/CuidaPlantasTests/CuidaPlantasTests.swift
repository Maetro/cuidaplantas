import XCTest
@testable import CuidaPlantas

final class WateringScheduleTests: XCTestCase {
    private func d(_ y: Int, _ m: Int, _ day: Int) -> Date {
        Calendar.current.date(from: DateComponents(year: y, month: m, day: day, hour: 12))!
    }

    func testSeasonFactors() {
        XCTAssertEqual(WateringSchedule.effectiveInterval(baseDays: 7, date: d(2026, 4, 10)), 7)
        XCTAssertEqual(WateringSchedule.effectiveInterval(baseDays: 10, date: d(2026, 7, 10)), 7)
        XCTAssertEqual(WateringSchedule.effectiveInterval(baseDays: 10, date: d(2026, 12, 28)), 15)
        XCTAssertEqual(WateringSchedule.effectiveInterval(baseDays: 1, date: d(2026, 7, 1)), 1)
    }

    func testNextAndLabels() {
        let next = WateringSchedule.nextWatering(lastWatered: d(2026, 12, 20), baseDays: 10, today: d(2026, 12, 28))
        XCTAssertEqual(WateringSchedule.daysUntil(next, today: d(2026, 12, 28)), 7)
        XCTAssertEqual(WateringSchedule.label(0), "Hoy")
        XCTAssertEqual(WateringSchedule.label(-3), "Hace 3 días")
        XCTAssertEqual(WateringSchedule.label(1), "Mañana")
        XCTAssertTrue(WateringSchedule.isDue(-1))
    }
}

final class ClaudeParseTests: XCTestCase {
    func testParsesJsonWithNoise() {
        let a = ClaudeClient.parseAnalysis("""
        Aquí tienes: {"plant_id": 2, "is_plant": true, "species": "Monstera", "suggested_name": "Mon", "watering_interval_days": 8, "answer": "Está bien."} fin
        """)
        XCTAssertEqual(a.plantId, 2)
        XCTAssertEqual(a.intervalDays, 8)
        XCTAssertEqual(a.answer, "Está bien.")
    }

    func testNullPlantAndFallback() {
        let a = ClaudeClient.parseAnalysis(#"{"plant_id": null, "is_plant": false, "answer": "x", "watering_interval_days": 400}"#)
        XCTAssertNil(a.plantId)
        XCTAssertFalse(a.isPlant)
        XCTAssertNil(a.intervalDays)
        XCTAssertEqual(ClaudeClient.parseAnalysis("hola").answer, "hola")
    }
}

final class BackupTests: XCTestCase {
    func testZipRoundTrip() throws {
        let files = [("a.txt", Data("hola".utf8)), ("photos/b.jpg", Data([1, 2, 3, 4]))]
        let back = try Zip.read(Zip.write(files))
        XCTAssertEqual(back["a.txt"], Data("hola".utf8))
        XCTAssertEqual(back["photos/b.jpg"], Data([1, 2, 3, 4]))
    }

    func testExportImportKeepsHistory() throws {
        var p = Plant(name: "Monstera", species: "Monstera deliciosa", intervalDays: 8)
        p.entries = [Entry(type: .RIEGO, date: Date(timeIntervalSince1970: 1_766_000_000)),
                     Entry(type: .PREGUNTA, date: Date(timeIntervalSince1970: 1_766_500_000), question: "¿Hojas marrones?", answer: "Falta humedad.")]
        let zip = try Backup.export([p])
        let back = try Backup.importPlants(from: zip)
        XCTAssertEqual(back.count, 1)
        XCTAssertEqual(back[0].name, "Monstera")
        XCTAssertEqual(back[0].intervalDays, 8)
        XCTAssertEqual(back[0].entries.count, 2)
        XCTAssertEqual(back[0].entries.first { $0.type == .PREGUNTA }?.answer, "Falta humedad.")
    }

    func testRejectsNewerVersion() throws {
        let json = #"{"version": 99, "exportedAt": 0, "plants": [], "entries": []}"#
        let zip = Zip.write([("data.json", Data(json.utf8))])
        XCTAssertThrowsError(try Backup.importPlants(from: zip))
    }
}
