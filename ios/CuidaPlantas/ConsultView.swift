import SwiftUI
import PhotosUI

enum ConsultState: Equatable {
    case editing, loading, failed(String), done(Analysis)
}

@MainActor
final class ConsultModel: ObservableObject {
    @Published var photoFile: String?
    @Published var question = ""
    @Published var state = ConsultState.editing
    private var saved = false

    func setPhoto(_ image: UIImage) {
        if let old = photoFile { PhotoStore.delete(old) }
        photoFile = PhotoStore.save(image)
    }

    /// Si se cierra sin guardar en el historial, la foto no se queda en el iPhone.
    func discardIfUnsaved() {
        if !saved, let f = photoFile { PhotoStore.delete(f); photoFile = nil }
    }

    func ask(store: Store, plantId: Plant.ID?) async {
        let key = Keychain.read()
        guard !key.isEmpty else { state = .failed("Falta la clave de Claude. Añádela en Ajustes."); return }
        state = .loading
        let chosen = plantId.flatMap { store.plant($0) }.map { [$0] } ?? store.sortedPlants
        let candidates = chosen.enumerated().map { (i, p) in
            Candidate(id: i + 1, name: p.name, species: p.species, photoFile: p.lastPhotoFile, history: Self.history(p))
        }
        do {
            let a = try await ClaudeClient(apiKey: key).analyze(photoFile: photoFile, question: question, candidates: candidates, identify: plantId == nil)
            state = .done(a)
        } catch let e as ClaudeError {
            state = .failed(e.message)
        } catch {
            state = .failed("Algo ha ido mal. Inténtalo otra vez.")
        }
    }

    /// Traduce el id numérico que devuelve la IA (1, 2, 3…) a la planta correspondiente.
    func matched(_ a: Analysis, in store: Store) -> Plant? {
        guard let n = a.plantId, n >= 1, n <= store.sortedPlants.count else { return nil }
        return store.sortedPlants[n - 1]
    }

    private static func history(_ p: Plant) -> String {
        p.sortedEntries.prefix(8).reversed().map { e -> String in
            let day = shortDate(e.date)
            if e.type == .RIEGO { return "- \(day): regada" }
            let parts = [e.question.flatMap { $0.isEmpty ? nil : "pregunta: \($0)" },
                         e.answer.map { "respuesta: \($0.prefix(160))" }].compactMap { $0 }
            return "- \(day): " + (parts.isEmpty ? "foto" : parts.joined(separator: "; "))
        }.joined(separator: "\n")
    }

    func save(_ a: Analysis, to plantId: Plant.ID, store: Store) {
        let q = question.trimmingCharacters(in: .whitespacesAndNewlines)
        store.add(Entry(type: photoFile != nil ? .FOTO : .PREGUNTA, photoFile: photoFile,
                        question: q.isEmpty ? nil : q, answer: a.answer.isEmpty ? nil : a.answer), to: plantId)
        saved = true
    }

    func saveAsNew(name: String, interval: Int, _ a: Analysis, store: Store) {
        let id = store.addPlant(name: name, interval: interval, species: a.species)
        save(a, to: id, store: store)
    }
}

struct ConsultView: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    @StateObject private var model = ConsultModel()
    let plantId: Plant.ID?
    @State private var camera = false
    @State private var pickerItem: PhotosPickerItem?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    Group {
                        if let f = model.photoFile { Color.clear.frame(height: 260).overlay(PlantImage(file: f)) }
                        else { Text("Aún no hay foto").foregroundStyle(.secondary).frame(maxWidth: .infinity, minHeight: 160) }
                    }
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))

                    if case .done(let a) = model.state {
                        ConsultResult(model: model, analysis: a, plantId: plantId) { dismiss() }
                    } else {
                        HStack(spacing: 12) {
                            if UIImagePickerController.isSourceTypeAvailable(.camera) {
                                BigButton(title: "Hacer foto") { camera = true }
                            }
                            PhotosPicker(selection: $pickerItem, matching: .images) {
                                Text("Galería").font(.headline).frame(maxWidth: .infinity, minHeight: 28)
                            }
                            .buttonStyle(.borderedProminent).tint(Color(uiColor: .tertiarySystemFill))
                            .foregroundStyle(Color.primary).controlSize(.large)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        TextField("¿Qué quieres preguntar? (opcional)", text: $model.question, axis: .vertical)
                            .lineLimit(2...5).padding(12)
                            .background(Theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        switch model.state {
                        case .loading:
                            HStack { ProgressView(); Text("Mirando tu planta…") }.padding(.top, 8)
                        default:
                            if case .failed(let m) = model.state { Text(m).foregroundStyle(.red).multilineTextAlignment(.center) }
                            BigButton(title: "Preguntar") { Task { await model.ask(store: store, plantId: plantId) } }
                                .disabled(model.photoFile == nil && model.question.trimmingCharacters(in: .whitespaces).isEmpty)
                        }
                    }
                }.padding(16)
            }
            .background(Theme.background)
            .navigationTitle("Nueva consulta")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } } }
            .fullScreenCover(isPresented: $camera) {
                CameraPicker { model.setPhoto($0) }.ignoresSafeArea()
            }
            .onChange(of: pickerItem) { _, item in
                guard let item else { return }
                Task {
                    if let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data) { model.setPhoto(img) }
                    pickerItem = nil
                }
            }
            .onDisappear { model.discardIfUnsaved() }
        }
    }
}

struct ConsultResult: View {
    @EnvironmentObject var store: Store
    @ObservedObject var model: ConsultModel
    let analysis: Analysis
    let plantId: Plant.ID?
    let finish: () -> Void

    @State private var forceNew = false
    @State private var picking = false
    @State private var name = ""
    @State private var days = 7

    var body: some View {
        let matched = model.matched(analysis, in: store)
        VStack(alignment: .leading, spacing: 14) {
            if !analysis.answer.isEmpty {
                Text(analysis.answer).font(.body).padding(16).frame(maxWidth: .infinity, alignment: .leading)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            }
            if let plantId {
                BigButton(title: "Guardar en el historial") { model.save(analysis, to: plantId, store: store); finish() }
            } else if !analysis.isPlant {
                Text("No parece una planta, así que no la guardo.").foregroundStyle(.secondary)
                BigButton(title: "Cerrar", primary: false) { finish() }
            } else if let matched, !forceNew {
                Text("Parece tu \(matched.name)").font(.title2.bold())
                Text("Coincide con las fotos que tengo guardadas.").foregroundStyle(.secondary)
                BigButton(title: "Sí, es esa") { model.save(analysis, to: matched.id, store: store); finish() }
                if store.plants.count > 1 { BigButton(title: "No, es otra de mis plantas", primary: false) { picking = true } }
                BigButton(title: "Es una planta nueva", primary: false) { forceNew = true }
            } else {
                Text(store.plants.isEmpty ? "Vamos a añadirla" : "No la tengo registrada").font(.title2.bold())
                if !store.plants.isEmpty { Text("¿Es una planta nueva?").foregroundStyle(.secondary) }
                TextField("Nombre de la planta", text: $name).padding(12)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                Stepper("Regar cada \(days) días en primavera", value: $days, in: 1...60)
                BigButton(title: "Sí, añadir planta nueva") {
                    model.saveAsNew(name: name.isEmpty ? "Planta nueva" : name, interval: days, analysis, store: store); finish()
                }
                if !store.plants.isEmpty { BigButton(title: "No, es una de mis plantas", primary: false) { picking = true } }
            }
        }
        .onAppear { name = analysis.suggestedName; days = analysis.intervalDays ?? 7 }
        .confirmationDialog("¿Cuál es?", isPresented: $picking) {
            ForEach(store.sortedPlants) { p in
                Button(p.name) { model.save(analysis, to: p.id, store: store); finish() }
            }
        }
    }

}
