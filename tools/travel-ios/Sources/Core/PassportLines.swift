import Foundation
import Vision

enum PassportLines {
    struct Candidate {
        let text: String
        let confidence: Float

        var compact: String {
            text.filter { !$0.isWhitespace }
        }
    }

    static func recognize(_ handler: VNImageRequestHandler) throws -> String {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.minimumTextHeight = 0.006
        request.usesLanguageCorrection = false
        request.recognitionLanguages = ["en-US"]
        try handler.perform([request])
        let rows = (request.results ?? []).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
        return try select(rows.map { row in
            row.topCandidates(3).map { Candidate(text: $0.string, confidence: $0.confidence) }
        })
    }

    // Observations are top to bottom, candidates best first. Never repair OCR or choose
    // between competing readings using check digits. The shared JS parser verifies TD3.
    static func select(_ observations: [[Candidate]]) throws -> String {
        let unclear = TravelError("Could not read two clear passport lines. Try again without glare or enter manually.")
        var lines: [String] = []
        for candidates in observations {
            guard let best = candidates.first else { continue }
            let line = best.compact
            guard line.count == 44 else { continue }
            guard best.confidence >= 0.7,
                  !candidates.dropFirst().contains(where: {
                      best.confidence - $0.confidence <= 0.1 && $0.compact != line
                  }) else { throw unclear }
            lines.append(line)
        }
        guard lines.count == 2,
              lines[0].range(of: #"^P[A-Z<](?:[A-Z]{3}|D<<)[A-Z<]{39}$"#, options: .regularExpression) != nil,
              lines[1].range(of: #"^[A-Z0-9<]{9}[0-9](?:[A-Z]{3}|D<<)[0-9]{7}[MFX<][0-9]{7}[A-Z0-9<]{14}[0-9<][0-9]$"#,
                             options: .regularExpression) != nil else { throw unclear }
        return lines.joined(separator: "\n")
    }
}
