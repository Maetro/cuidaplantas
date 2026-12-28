import Foundation

enum EntryType: String, Codable {
    case FOTO, PREGUNTA, RIEGO, NOTA
}

struct Entry: Codable, Identifiable, Equatable {
    var id = UUID()
    var type: EntryType
    var date = Date()
    /// Nombre del archivo de la foto dentro de la carpeta de fotos de la app.
    var photoFile: String?
    var question: String?
    var answer: String?
}

struct Plant: Codable, Identifiable, Equatable {
    var id = UUID()
    var name: String
    var species = ""
    /// Días entre riegos en primavera/otoño. Se ajusta según la estación.
    var intervalDays = 7
    var createdAt = Date()
    var entries: [Entry] = []

    /// Entradas de la más reciente a la más antigua.
    var sortedEntries: [Entry] { entries.sorted { $0.date > $1.date } }

    var lastPhotoFile: String? { sortedEntries.first { $0.photoFile != nil }?.photoFile }

    var lastWatered: Date {
        entries.filter { $0.type == .RIEGO }.map(\.date).max() ?? createdAt
    }

    func nextWatering(today: Date = Date()) -> Date {
        WateringSchedule.nextWatering(lastWatered: lastWatered, baseDays: intervalDays, today: today)
    }

    func daysUntilWatering(today: Date = Date()) -> Int {
        WateringSchedule.daysUntil(nextWatering(today: today), today: today)
    }
}
