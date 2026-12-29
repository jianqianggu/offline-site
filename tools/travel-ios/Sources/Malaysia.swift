import AppIntents
import Foundation
import UserNotifications

extension Malaysia {
    private static let reminder = "travel.review."

    static func schedule(_ day: String) async throws -> String {
        _ = try reminderTime(arriving: day, now: Date())
        let center = UNUserNotificationCenter.current()
        let granted = try await center.requestAuthorization(options: [.alert, .sound])
        let settings = await center.notificationSettings()
        guard granted, settings.authorizationStatus == .authorized,
              settings.alertSetting == .enabled || settings.notificationCenterSetting == .enabled
                || settings.lockScreenSetting == .enabled else {
            throw TravelError("Enable notifications for Offline Travel in Settings to set a reminder.")
        }
        // Recheck after the permission prompt, which can stay open past midnight.
        let fire = try reminderTime(arriving: day, now: Date())
        let components = calendar.dateComponents(
            [.calendar, .timeZone, .year, .month, .day, .hour, .minute, .second], from: fire
        )
        let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
        guard trigger.nextTriggerDate() != nil else {
            throw TravelError("Too late to set a reminder. Review the form now.")
        }
        let content = UNMutableNotificationContent()
        content.title = "Offline Travel"
        content.body = "Tap to review your travel checklist."
        content.sound = .default
        // The date is only a local routing key; repeated requests for one day replace each other.
        let request = UNNotificationRequest(identifier: reminder + day, content: content, trigger: trigger)
        try await center.add(request)
        let when = formatter("yyyy-MM-dd HH:mm:ss", zone: calendar.timeZone).string(from: fire)
        return "Reminder set for \(when) (UTC+8)."
    }

    @MainActor static func open(_ response: UNNotificationResponse) {
        let id = response.notification.request.identifier
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              id.hasPrefix(reminder) else { return }
        let date = String(id.dropFirst(reminder.count))
        if parse(date) != nil { TripLaunch.open(date) }
    }
}

struct MalaysiaTomorrow: AppIntent {
    static var title: LocalizedStringResource = "Plan Malaysia Tomorrow"
    static var openAppWhenRun = true

    @MainActor func perform() async throws -> some IntentResult {
        TripLaunch.open(Malaysia.tomorrow(from: Date()))
        return .result()
    }
}

struct MalaysiaOnDate: AppIntent {
    static var title: LocalizedStringResource = "Plan Malaysia Arrival"
    static var openAppWhenRun = true
    @Parameter(title: "Arrival date", kind: .date, requestValueDialog: "Which day do you arrive in Malaysia?")
    var arrival: Date

    @MainActor func perform() async throws -> some IntentResult {
        // Preserve the calendar day picked in Shortcuts, not the instant of local midnight.
        TripLaunch.open(Malaysia.day(arrival, zone: .current))
        return .result()
    }
}

struct TravelShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: MalaysiaTomorrow(), phrases: [
            "I'm going to Malaysia tomorrow with \(.applicationName)",
            "Plan Malaysia tomorrow with \(.applicationName)"
        ], shortTitle: "Malaysia Tomorrow", systemImageName: "airplane")
        AppShortcut(intent: MalaysiaOnDate(), phrases: [
            "Plan Malaysia with \(.applicationName)"
        ], shortTitle: "Malaysia Arrival", systemImageName: "calendar")
    }
}
