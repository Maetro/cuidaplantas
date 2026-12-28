import Foundation

/// Estaciones del hemisferio norte. En invierno se riega menos y en verano más.
enum Season: CaseIterable {
    case primavera, verano, otono, invierno

    var label: String {
        switch self {
        case .primavera: return "primavera"
        case .verano: return "verano"
        case .otono: return "otoño"
        case .invierno: return "invierno"
        }
    }

    var factor: Double {
        switch self {
        case .primavera, .otono: return 1.0
        case .verano: return 0.7
        case .invierno: return 1.5
        }
    }

    var hint: String {
        switch self {
        case .primavera, .otono: return "Riego normal."
        case .verano: return "Hace calor: se riega más a menudo."
        case .invierno: return "Hace frío: se riega menos."
        }
    }

    static func of(_ date: Date, calendar: Calendar = .current) -> Season {
        switch calendar.component(.month, from: date) {
        case 3, 4, 5: return .primavera
        case 6, 7, 8: return .verano
        case 9, 10, 11: return .otono
        default: return .invierno
        }
    }
}

enum WateringSchedule {
    /// Días entre riegos para la estación de `date`, a partir del intervalo base (primavera/otoño).
    static func effectiveInterval(baseDays: Int, date: Date, calendar: Calendar = .current) -> Int {
        max(1, Int((Double(baseDays) * Season.of(date, calendar: calendar).factor).rounded()))
    }

    static func nextWatering(lastWatered: Date, baseDays: Int, today: Date, calendar: Calendar = .current) -> Date {
        let days = effectiveInterval(baseDays: baseDays, date: today, calendar: calendar)
        return calendar.date(byAdding: .day, value: days, to: calendar.startOfDay(for: lastWatered)) ?? lastWatered
    }

    static func daysUntil(_ next: Date, today: Date, calendar: Calendar = .current) -> Int {
        calendar.dateComponents([.day], from: calendar.startOfDay(for: today), to: calendar.startOfDay(for: next)).day ?? 0
    }

    static func label(_ days: Int) -> String {
        switch days {
        case ..<(-1): return "Hace \(-days) días"
        case -1: return "Desde ayer"
        case 0: return "Hoy"
        case 1: return "Mañana"
        default: return "En \(days) días"
        }
    }

    static func isDue(_ days: Int) -> Bool { days <= 0 }
}
