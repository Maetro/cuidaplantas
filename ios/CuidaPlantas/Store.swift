import Foundation
import SwiftUI

/// Guarda plantas e historial en un archivo JSON dentro del iPhone.
@MainActor
final class Store: ObservableObject {
    @Published private(set) var plants: [Plant] = []
    private let fileURL: URL

    init(fileURL: URL? = nil) {
        if let fileURL {
            self.fileURL = fileURL
        } else {
            let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            self.fileURL = dir.appendingPathComponent("plantas.json")
        }
        load()
    }

    var sortedPlants: [Plant] {
        plants.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }

    func plant(_ id: Plant.ID) -> Plant? { plants.first { $0.id == id } }

    // MARK: Cambios

    @discardableResult
    func addPlant(name: String, interval: Int, species: String = "") -> Plant.ID {
        let p = Plant(name: name.trimmingCharacters(in: .whitespaces), species: species, intervalDays: interval)
        plants.append(p)
        save()
        return p.id
    }

    func update(_ id: Plant.ID, name: String, interval: Int) {
        guard let i = plants.firstIndex(where: { $0.id == id }) else { return }
        plants[i].name = name.trimmingCharacters(in: .whitespaces)
        plants[i].intervalDays = interval
        save()
    }

    func delete(_ id: Plant.ID) {
        guard let p = plant(id) else { return }
        p.entries.compactMap(\.photoFile).forEach(PhotoStore.delete)
        plants.removeAll { $0.id == id }
        save()
    }

    func water(_ id: Plant.ID) { add(Entry(type: .RIEGO), to: id) }

    func add(_ entry: Entry, to id: Plant.ID) {
        guard let i = plants.firstIndex(where: { $0.id == id }) else { return }
        plants[i].entries.append(entry)
        save()
    }

    /// Sustituye todos los datos por los importados (borra las fotos anteriores).
    func replaceAll(with imported: [Plant]) {
        plants.flatMap(\.entries).compactMap(\.photoFile).forEach(PhotoStore.delete)
        plants = imported
        save()
    }

    // MARK: Disco

    private func load() {
        guard let data = try? Data(contentsOf: fileURL) else { return }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        plants = (try? decoder.decode([Plant].self, from: data)) ?? []
    }

    private func save() {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        if let data = try? encoder.encode(plants) {
            try? data.write(to: fileURL, options: .atomic)
        }
        Reminders.reschedule(plants: plants)
    }
}
