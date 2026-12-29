import Foundation

@main enum CoreChecks {
    static func main() throws {
        let iso = ISO8601DateFormatter()
        func instant(_ value: String) -> Date { iso.date(from: value)! }

        // At 16:00 UTC the Malaysia date changes, even if the phone is elsewhere.
        precondition(Malaysia.tomorrow(from: instant("2027-12-30T15:59:59Z")) == "2027-12-31")
        precondition(Malaysia.tomorrow(from: instant("2027-12-30T16:00:00Z")) == "2028-01-01")
        let selected = instant("2028-02-29T10:00:00Z")
        precondition(Malaysia.day(selected, zone: TimeZone(secondsFromGMT: 14 * 3600)!) == "2028-03-01")
        let early = try Malaysia.reminderTime(arriving: "2028-03-01", now: instant("2028-02-01T00:00:00Z"))
        precondition(early == instant("2028-02-28T01:00:00Z"))  // Feb 29 is included.
        let late = try Malaysia.reminderTime(arriving: "2028-03-01", now: instant("2028-03-01T15:58:59Z"))
        precondition(late == instant("2028-03-01T15:59:59Z"))
        rejects { try Malaysia.reminderTime(arriving: "2028-03-01", now: instant("2028-03-01T15:59:00Z")) }
        rejects { try Malaysia.reminderTime(arriving: "2028-03-01", now: instant("2028-03-01T16:00:00Z")) }
        for invalid in ["2027-02-29", "2028-2-29", "2028-02-29T00:00:00Z"] {
            rejects { try Malaysia.reminderTime(arriving: invalid, now: instant("2027-01-01T00:00:00Z")) }
        }
        print("Passed Malaysia intent and reminder dates")

        typealias Candidate = PassportLines.Candidate
        let first = "P<UTOTEST<<SAMPLE" + String(repeating: "<", count: 27)
        let second = "A123456780UTO0001011X4001012" + String(repeating: "<", count: 15) + "3"
        let name = Candidate(text: first, confidence: 0.98)
        let document = Candidate(text: second, confidence: 0.97)
        let other = Candidate(text: "B" + second.dropFirst(), confidence: 0.96)
        let label = Candidate(text: "SPECIMEN", confidence: 1)
        let reading = try PassportLines.select([[label], [name], [document]])
        precondition(reading == first + "\n" + second)
        rejects { try PassportLines.select([[name], [document, other]]) }
        rejects { try PassportLines.select([[name], [document], [other]]) }
        rejects { try PassportLines.select([[name], [Candidate(text: second, confidence: 0.5)]]) }
        rejects { try PassportLines.select([[name], [Candidate(text: "?" + second.dropFirst(), confidence: 1)]]) }
        rejects { try PassportLines.select([[document], [name]]) }
        rejects { try PassportLines.select([[name]]) }
        print("Passed camera line selection and ambiguity checks")
    }

    static func rejects<T>(_ read: () throws -> T, line: UInt = #line) {
        do {
            _ = try read()
            fatalError("Expected rejection at line \(line)")
        } catch is TravelError {
            return
        } catch {
            fatalError("Unexpected error type at line \(line)")
        }
    }
}
