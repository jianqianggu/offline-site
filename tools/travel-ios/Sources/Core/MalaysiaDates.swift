import Foundation

struct TravelError: Error {
    let message: String
    init(_ message: String) { self.message = message }
}

enum Malaysia {
    static let calendar: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 8 * 3600)!
        return calendar
    }()

    static func formatter(_ format: String, zone: TimeZone) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = calendar
        formatter.timeZone = zone
        formatter.dateFormat = format
        return formatter
    }

    static func day(_ date: Date, zone: TimeZone = calendar.timeZone) -> String {
        formatter("yyyy-MM-dd", zone: zone).string(from: date)
    }

    static func tomorrow(from now: Date) -> String {
        day(calendar.date(byAdding: .day, value: 1, to: now)!)
    }

    static func parse(_ day: String) -> Date? {
        let format = formatter("yyyy-MM-dd", zone: calendar.timeZone)
        guard day.utf8.count == 10, let date = format.date(from: day),
              format.string(from: date) == day else { return nil }
        return date
    }

    // Three Malaysia calendar days inclusive. Do not let a late reminder roll past arrival day.
    static func reminderTime(arriving day: String, now: Date) throws -> Date {
        guard let arrival = parse(day), let end = calendar.date(byAdding: .day, value: 1, to: arrival),
              end > now, let firstDay = calendar.date(byAdding: .day, value: -2, to: arrival),
              let morning = calendar.date(bySettingHour: 9, minute: 0, second: 0, of: firstDay) else {
            throw TravelError("Choose today or a later arrival date in Malaysia.")
        }
        let fire = max(morning, now.addingTimeInterval(60))
        guard fire < end else { throw TravelError("Too late to set a reminder. Review the form now.") }
        return fire
    }
}
