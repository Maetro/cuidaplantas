import Foundation

/// Copia de seguridad compatible con la app de Android (ver docs/formato-copia.md).
/// Es un .zip con data.json y photos/*.jpg. La clave de la API nunca se incluye.
enum Backup {
    static let version = 1

    struct File: Codable {
        var version: Int
        var exportedAt: Int64
        var plants: [P]
        var entries: [E]
    }

    struct P: Codable {
        var id: Int64
        var name: String
        var species: String
        var intervalDays: Int
        var createdAt: Int64
    }

    struct E: Codable {
        var id: Int64
        var plantId: Int64
        var type: String
        var date: Int64
        var photo: String?
        var question: String?
        var answer: String?
    }

    static func ms(_ d: Date) -> Int64 { Int64((d.timeIntervalSince1970 * 1000).rounded()) }
    static func date(_ ms: Int64) -> Date { Date(timeIntervalSince1970: Double(ms) / 1000) }

    // MARK: Exportar

    static func export(_ plants: [Plant], now: Date = Date()) throws -> Data {
        var files: [(name: String, data: Data)] = []
        var ps: [P] = [], es: [E] = []
        var entryId: Int64 = 0
        for (i, p) in plants.enumerated() {
            let pid = Int64(i + 1)
            ps.append(P(id: pid, name: p.name, species: p.species, intervalDays: p.intervalDays, createdAt: ms(p.createdAt)))
            for e in p.entries.sorted(by: { $0.date < $1.date }) {
                entryId += 1
                var photo: String?
                if let f = e.photoFile, let data = PhotoStore.data(f) {
                    photo = "photos/\(f)"
                    files.append((photo!, data))
                }
                es.append(E(id: entryId, plantId: pid, type: e.type.rawValue, date: ms(e.date), photo: photo, question: e.question, answer: e.answer))
            }
        }
        let json = try JSONEncoder().encode(File(version: version, exportedAt: ms(now), plants: ps, entries: es))
        return Zip.write([("data.json", json)] + files)
    }

    // MARK: Importar

    /// Lee la copia y guarda sus fotos. Devuelve las plantas listas para sustituir las actuales.
    static func importPlants(from zip: Data) throws -> [Plant] {
        let files = try Zip.read(zip)
        guard let json = files["data.json"] else { throw Zip.ZipError(message: "La copia no tiene datos (falta data.json).") }
        let file: File
        do { file = try JSONDecoder().decode(File.self, from: json) }
        catch { throw Zip.ZipError(message: "No entiendo los datos de la copia.") }
        guard file.version <= version else {
            throw Zip.ZipError(message: "La copia es de una versión más nueva de la app. Actualiza CuidaPlantas.")
        }
        var byId: [Int64: Plant] = [:]
        var order: [Int64] = []
        for p in file.plants {
            byId[p.id] = Plant(name: p.name, species: p.species, intervalDays: min(max(p.intervalDays, 1), 60), createdAt: date(p.createdAt))
            order.append(p.id)
        }
        for e in file.entries {
            guard byId[e.plantId] != nil, let type = EntryType(rawValue: e.type) else { continue }
            var photoFile: String?
            if let path = e.photo, let data = files[path] { photoFile = PhotoStore.saveData(data) }
            byId[e.plantId]!.entries.append(Entry(type: type, date: date(e.date), photoFile: photoFile, question: e.question, answer: e.answer))
        }
        return order.compactMap { byId[$0] }
    }
}
