import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    @State private var key = Keychain.read()
    @State private var show = false
    @AppStorage(Reminders.enabledKey) private var remindersOn = true
    @State private var exportURL: URL?
    @State private var importing = false
    @State private var confirmImport: URL?
    @State private var message: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        Group {
                            if show { TextField("sk-ant-…", text: $key) } else { SecureField("sk-ant-…", text: $key) }
                        }
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .onChange(of: key) { _, v in Keychain.write(v.trimmingCharacters(in: .whitespacesAndNewlines)) }
                        Button(show ? "Ocultar" : "Ver") { show.toggle() }.buttonStyle(.borderless)
                    }
                } header: { Text("Clave de Claude") } footer: {
                    Text("Se guarda solo en este iPhone. Se necesita para que la IA mire las fotos y responda.")
                }
                Section {
                    Toggle("Avisarme del riego", isOn: $remindersOn)
                        .onChange(of: remindersOn) { _, _ in Reminders.requestPermission(); Reminders.reschedule(plants: store.plants) }
                } header: { Text("Avisos") } footer: { Text("Una notificación a las 9:00 los días que toque regar.") }
                Section {
                    if let exportURL {
                        ShareLink(item: exportURL) { Label("Guardar o enviar la copia", systemImage: "square.and.arrow.up") }
                    }
                    Button { prepareExport() } label: { Label("Preparar copia de seguridad", systemImage: "externaldrive") }
                    Button { importing = true } label: { Label("Importar copia", systemImage: "square.and.arrow.down") }
                } header: { Text("Copia de seguridad") } footer: {
                    Text("La copia incluye plantas, fotos e historial, pero no la clave. Sirve también para la app de Android. Al importar se sustituyen los datos de este iPhone.")
                }
                if let message { Section { Text(message) } }
            }
            .navigationTitle("Ajustes")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Listo") { dismiss() } } }
            .fileImporter(isPresented: $importing, allowedContentTypes: [.zip]) { result in
                if case .success(let url) = result { confirmImport = url }
            }
            .alert("¿Sustituir los datos?", isPresented: Binding(get: { confirmImport != nil }, set: { if !$0 { confirmImport = nil } })) {
                Button("Importar", role: .destructive) { if let u = confirmImport { runImport(u) }; confirmImport = nil }
                Button("Cancelar", role: .cancel) { confirmImport = nil }
            } message: { Text("Se borrarán las plantas y fotos que hay ahora en este iPhone y se pondrán las de la copia.") }
        }
    }

    private func prepareExport() {
        do {
            let data = try Backup.export(store.plants)
            let c = Calendar.current.dateComponents([.year, .month, .day], from: Date())
            let name = String(format: "cuidaplantas-%04d-%02d-%02d.zip", c.year!, c.month!, c.day!)
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            try data.write(to: url, options: .atomic)
            exportURL = url
            message = "Copia lista. Toca «Guardar o enviar la copia»."
        } catch { message = "No he podido preparar la copia." }
    }

    private func runImport(_ url: URL) {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        do {
            let plants = try Backup.importPlants(from: Data(contentsOf: url))
            store.replaceAll(with: plants)
            message = "Copia importada: \(plants.count) plantas."
        } catch let e as LocalizedError {
            message = e.errorDescription ?? "No he podido importar la copia."
        } catch { message = "No he podido importar la copia." }
    }
}
