import Foundation
import UserNotifications

/// Avisos de riego: una notificación a las 9:00 los próximos días en que toque regar.
enum Reminders {
    static let enabledKey = "remindersOn"
    private static let prefix = "riego-"
    private static let daysAhead = 14

    static var enabled: Bool {
        get { UserDefaults.standard.object(forKey: enabledKey) as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: enabledKey) }
    }

    static func requestPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
    }

    /// Qué plantas tocan cada uno de los próximos días (las atrasadas siguen saliendo hasta que se rieguen).
    static func plan(plants: [Plant], from today: Date = Date(), calendar: Calendar = .current) -> [(day: Date, names: [String])] {
        (0..<daysAhead).compactMap { offset in
            guard let day = calendar.date(byAdding: .day, value: offset, to: calendar.startOfDay(for: today)) else { return nil }
            let due = plants.filter { WateringSchedule.isDue($0.daysUntilWatering(today: day)) }
                .map(\.name).sorted()
            return due.isEmpty ? nil : (day, due)
        }
    }

    static func reschedule(plants: [Plant], now: Date = Date()) {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { pending in
            let old = pending.map(\.identifier).filter { $0.hasPrefix(prefix) }
            center.removePendingNotificationRequests(withIdentifiers: old)
            guard enabled else { return }
            let calendar = Calendar.current
            for item in plan(plants: plants, from: now, calendar: calendar) {
                guard let fire = calendar.date(bySettingHour: 9, minute: 0, second: 0, of: item.day), fire > now else { continue }
                let content = UNMutableNotificationContent()
                content.title = "Hora de regar"
                content.body = "Hoy toca regar: " + item.names.joined(separator: ", ")
                content.sound = .default
                let comps = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: fire)
                let trigger = UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
                center.add(UNNotificationRequest(identifier: "\(prefix)\(comps.year!)-\(comps.month!)-\(comps.day!)", content: content, trigger: trigger))
            }
        }
    }
}
