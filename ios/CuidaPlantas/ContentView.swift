import SwiftUI

struct ContentView: View {
    var body: some View {
        TabView {
            HomeView().tabItem { Label("Plantas", systemImage: "leaf.fill") }
            AvisosView().tabItem { Label("Avisos", systemImage: "bell.fill") }
        }
    }
}

// MARK: - Mis plantas

struct HomeView: View {
    @EnvironmentObject var store: Store
    @State private var consulting = false
    @State private var adding = false
    @State private var settings = false

    private let columns = [GridItem(.adaptive(minimum: 150), spacing: 14)]

    var body: some View {
        NavigationStack {
            ScrollView {
                if store.plants.isEmpty {
                    VStack(spacing: 8) {
                        Image(systemName: "leaf").font(.system(size: 48)).foregroundStyle(Theme.green)
                        Text("Todavía no hay plantas").font(.headline)
                        Text("Haz una foto a una planta y Claude te ayuda a registrarla.").foregroundStyle(.secondary).multilineTextAlignment(.center)
                    }.padding(.top, 80).padding(.horizontal, 32)
                } else {
                    LazyVGrid(columns: columns, spacing: 14) {
                        ForEach(store.sortedPlants) { p in
                            NavigationLink(value: p.id) { PlantCard(plant: p) }.buttonStyle(.plain)
                        }
                    }.padding(16)
                }
            }
            .background(Theme.background)
            .navigationTitle("Mis plantas")
            .navigationDestination(for: Plant.ID.self) { PlantView(id: $0) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { settings = true } label: { Image(systemName: "gearshape") }.accessibilityLabel("Ajustes")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { adding = true } label: { Image(systemName: "plus") }.accessibilityLabel("Añadir planta")
                }
            }
            .safeAreaInset(edge: .bottom) {
                BigButton(title: "📷  Hacer foto o preguntar") { consulting = true }
                    .padding(.horizontal, 16).padding(.vertical, 8).background(.bar)
            }
            .sheet(isPresented: $consulting) { ConsultView(plantId: nil) }
            .sheet(isPresented: $adding) { PlantForm(plant: nil) }
            .sheet(isPresented: $settings) { SettingsView() }
        }
    }
}

struct PlantCard: View {
    let plant: Plant
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear.frame(height: 150).overlay(PlantImage(file: plant.lastPhotoFile))
            VStack(alignment: .leading, spacing: 6) {
                Text(plant.name).font(.headline).lineLimit(1)
                DueChip(days: plant.daysUntilWatering())
            }.padding(12)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

// MARK: - Avisos

struct AvisosView: View {
    @EnvironmentObject var store: Store
    @State private var detail: Plant.ID?

    var body: some View {
        NavigationStack {
            let season = Season.of(Date())
            let sorted = store.plants.sorted { $0.daysUntilWatering() < $1.daysUntilWatering() }
            List {
                Section {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Estamos en \(season.label)").font(.headline)
                        Text(season.hint).foregroundStyle(.secondary)
                    }
                }
                if sorted.isEmpty {
                    Text("Aún no hay plantas.").foregroundStyle(.secondary)
                }
                ForEach(sorted) { p in
                    HStack {
                        NavigationLink(value: p.id) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(p.name).font(.headline)
                                DueChip(days: p.daysUntilWatering())
                                Text("Último riego: \(shortDate(p.lastWatered))").font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                    }
                    .swipeActions { Button("Regada") { store.water(p.id) }.tint(Theme.green) }
                }
            }
            .navigationTitle("Avisos")
            .navigationDestination(for: Plant.ID.self) { PlantView(id: $0) }
        }
    }
}

// MARK: - Una planta

struct PlantView: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    let id: Plant.ID
    @State private var editing = false
    @State private var deleting = false
    @State private var consulting = false

    var body: some View {
        if let plant = store.plant(id) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Color.clear.frame(height: 260).overlay(PlantImage(file: plant.lastPhotoFile))
                        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                    VStack(alignment: .leading, spacing: 10) {
                        if !plant.species.isEmpty { Text(plant.species).foregroundStyle(.secondary) }
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Próximo riego").foregroundStyle(.secondary)
                                DueChip(days: plant.daysUntilWatering())
                            }
                            Spacer()
                            Button("Ya la he regado") { store.water(id) }
                                .buttonStyle(.borderedProminent).controlSize(.large)
                        }
                        Text("Se riega cada \(WateringSchedule.effectiveInterval(baseDays: plant.intervalDays, date: Date())) días en \(Season.of(Date()).label).")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))

                    BigButton(title: "📷  Foto o pregunta") { consulting = true }

                    Text("Historial").font(.title3.bold())
                    if plant.entries.isEmpty {
                        Text("Aún no hay nada. Haz una foto o una pregunta para empezar.").foregroundStyle(.secondary)
                    }
                    ForEach(plant.sortedEntries) { EntryRow(entry: $0) }
                }.padding(16)
            }
            .background(Theme.background)
            .navigationTitle(plant.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("Editar", systemImage: "pencil") { editing = true }
                        Button("Borrar", systemImage: "trash", role: .destructive) { deleting = true }
                    } label: { Image(systemName: "ellipsis.circle") }
                }
            }
            .sheet(isPresented: $editing) { PlantForm(plant: plant) }
            .sheet(isPresented: $consulting) { ConsultView(plantId: id) }
            .alert("¿Borrar \(plant.name)?", isPresented: $deleting) {
                Button("Borrar", role: .destructive) { store.delete(id); dismiss() }
                Button("Cancelar", role: .cancel) {}
            } message: { Text("Se borrará también todo su historial.") }
        } else {
            Text("Esta planta ya no existe.").foregroundStyle(.secondary)
        }
    }
}

struct EntryRow: View {
    let entry: Entry
    var body: some View {
        let title: String = {
            switch entry.type {
            case .RIEGO: return "Riego"
            case .FOTO: return "Foto"
            case .PREGUNTA: return "Pregunta"
            case .NOTA: return "Nota"
            }
        }()
        VStack(alignment: .leading, spacing: 8) {
            Text("\(shortDate(entry.date)) · \(title)").font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
            if let f = entry.photoFile {
                Color.clear.frame(height: 180).overlay(PlantImage(file: f))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            if entry.type == .RIEGO { Text("💧 Regada") }
            if let q = entry.question, !q.isEmpty { Text(q).font(.body.weight(.medium)) }
            if let a = entry.answer, !a.isEmpty { Text(a) }
        }
        .padding(14).frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

// MARK: - Formulario de planta

struct PlantForm: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    let plant: Plant?
    @State private var name = ""
    @State private var days = 7

    var body: some View {
        NavigationStack {
            Form {
                TextField("Nombre", text: $name)
                Stepper("Regar cada \(days) días en primavera", value: $days, in: 1...60)
                Text("En verano se riega antes y en invierno más tarde, automáticamente.").font(.footnote).foregroundStyle(.secondary)
            }
            .navigationTitle(plant == nil ? "Planta nueva" : "Editar planta")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") {
                        if let plant { store.update(plant.id, name: name, interval: days) }
                        else { store.addPlant(name: name, interval: days) }
                        dismiss()
                    }.disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear { if let plant { name = plant.name; days = plant.intervalDays } }
        }
        .presentationDetents([.medium])
    }
}
