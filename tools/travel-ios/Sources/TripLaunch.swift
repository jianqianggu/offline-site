import WebKit

// Both the foreground App Intent and the notification tap can precede page startup.
@MainActor enum TripLaunch {
    static weak var readyPage: WKWebView? {
        didSet { deliver() }
    }
    private static var pending: String?

    static func open(_ day: String) {
        pending = day
        deliver()
    }

    private static func deliver() {
        guard let readyPage, let pending else { return }
        self.pending = nil
        readyPage.callAsyncJavaScript("window.startMalaysia(arrival)", arguments: ["arrival": pending],
                                      in: nil, in: .page, completionHandler: nil)
    }
}
