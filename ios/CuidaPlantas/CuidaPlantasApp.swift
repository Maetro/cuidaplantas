import SwiftUI

@main
struct CuidaPlantasApp: App {
    @StateObject private var store = Store()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(store)
                .tint(Theme.green)
                .onAppear { Reminders.requestPermission(); Reminders.reschedule(plants: store.plants) }
                .onChange(of: phase) { _, new in
                    if new == .active { Reminders.reschedule(plants: store.plants) }
                }
        }
    }
}
