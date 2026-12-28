import SwiftUI

enum Theme {
    static let green = Color(red: 0.141, green: 0.541, blue: 0.239)
    static let greenSoft = Color(red: 0.89, green: 0.96, blue: 0.91)
    static let greenText = Color(red: 0.12, green: 0.48, blue: 0.20)
    static let orange = Color(red: 0.69, green: 0.29, blue: 0.0)
    static let orangeSoft = Color(red: 1.0, green: 0.92, blue: 0.84)
    static let background = Color(uiColor: .systemGroupedBackground)
    static let card = Color(uiColor: .secondarySystemGroupedBackground)
}

struct BigButton: View {
    let title: String
    var primary = true
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(title).font(.headline).frame(maxWidth: .infinity, minHeight: 28)
        }
        .buttonStyle(.borderedProminent)
        .tint(primary ? Theme.green : Color(uiColor: .tertiarySystemFill))
        .foregroundStyle(primary ? Color.white : Color.primary)
        .controlSize(.large)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

struct PlantImage: View {
    let file: String?
    var body: some View {
        ZStack {
            Theme.greenSoft
            if let file, let img = PhotoStore.load(file) {
                Image(uiImage: img).resizable().scaledToFill()
            } else {
                Image(systemName: "leaf.fill").font(.largeTitle).foregroundStyle(Theme.green.opacity(0.5))
            }
        }
        .clipped()
    }
}

struct DueChip: View {
    let days: Int
    var body: some View {
        let due = WateringSchedule.isDue(days)
        Text(due ? "💧 " + WateringSchedule.label(days) : WateringSchedule.label(days))
            .font(.footnote.weight(.semibold))
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(due ? Theme.orangeSoft : Theme.greenSoft, in: Capsule())
            .foregroundStyle(due ? Theme.orange : Theme.greenText)
    }
}

let monthNames = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

func shortDate(_ d: Date) -> String {
    let c = Calendar.current.dateComponents([.day, .month, .year], from: d)
    return "\(c.day!) \(monthNames[c.month! - 1]) \(c.year!)"
}
