import UIKit
import WebKit

@MainActor private enum Page {
    static let root = Bundle.main.bundleURL.appendingPathComponent("Web", isDirectory: true)
    static let index = root.appendingPathComponent("travel/index.html")
    static let external: Set<String> = [
        "https://imigresen-online.imi.gov.my/mdac/main?registerMain",
        "https://imigresen-online.imi.gov.my/mdac/main",
        "https://offline.sg/"
    ]

    // A private world sees actual taps (including target=_blank), not page script requests.
    static let links = WKUserScript(source: """
        window.addEventListener('click', event => {
          const link = event.target.closest?.('a[href]');
          if (!link) return;
          event.preventDefault();
          if (event.isTrusted) window.webkit.messageHandlers.openLink.postMessage(link.href);
        }, true);
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient)
}

final class TravelViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var loadingIndex = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        // Navigation policy alone does not cover network subresources or fetch().
        let rules = #"[{"trigger":{"url-filter":"^https?:"},"action":{"type":"block"}},{"trigger":{"url-filter":"^wss?:"},"action":{"type":"block"}}]"#
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "OfflineTravel", encodedContentRuleList: rules
        ) { [weak self] list, _ in
            guard let self else { return }
            guard let list else {
                let message = UILabel(frame: view.bounds)
                message.text = "Offline protection unavailable. Reopen the app."
                message.textColor = .white
                message.numberOfLines = 0
                message.textAlignment = .center
                view.addSubview(message)
                return
            }
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .nonPersistent()
            let scripts = config.userContentController
            scripts.add(list)
            scripts.addUserScript(Page.links)
            let bridge = Bridge(self)
            scripts.addScriptMessageHandler(bridge, contentWorld: .page, name: "travel")
            scripts.addScriptMessageHandler(bridge, contentWorld: .defaultClient, name: "openLink")
            let page = WKWebView(frame: .zero, configuration: config)
            page.navigationDelegate = self
            page.uiDelegate = self
            page.allowsLinkPreview = false
            page.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(page)
            let safe = view.safeAreaLayoutGuide
            NSLayoutConstraint.activate([
                page.topAnchor.constraint(equalTo: safe.topAnchor),
                page.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
                page.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
                page.trailingAnchor.constraint(equalTo: safe.trailingAnchor)
            ])
            load(page)
        }
    }

    private func load(_ page: WKWebView) {
        TripLaunch.readyPage = nil
        loadingIndex = true
        page.loadFileURL(Page.index, allowingReadAccessTo: Page.root)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load(webView) }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard loadingIndex, action.targetFrame?.isMainFrame == true,
              action.request.url == Page.index else { return .cancel }
        loadingIndex = false
        return .allow
    }

    func webView(_ webView: WKWebView, decideMediaCapturePermissionsFor origin: WKSecurityOrigin,
                 initiatedBy frame: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision {
        .deny
    }
}

@MainActor private final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    private weak var presenter: UIViewController?
    private let vault = PassportVault()
    private var busy = false

    init(_ presenter: UIViewController) { self.presenter = presenter }

    func userContentController(_ controller: WKUserContentController,
                               didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard let presenter, let page = message.webView,
              page.configuration.userContentController === controller,
              message.frameInfo.isMainFrame, message.frameInfo.request.url == Page.index,
              page.url == Page.index else { return (nil, "Only the bundled travel page can use this action.") }
        if message.name == "openLink" {
            guard let href = message.body as? String, Page.external.contains(href),
                  let url = URL(string: href) else { return (nil, "Link not permitted.") }
            return (await UIApplication.shared.open(url), nil)
        }
        guard message.name == "travel", let body = message.body as? [String: String],
              let action = body["action"] else { return (nil, "Invalid travel request.") }
        if action == "ready" {
            TripLaunch.readyPage = page
            return (true, nil)
        }
        guard !busy else { return (nil, "Finish the current action first.") }
        busy = true
        defer { busy = false }
        do {
            switch action {
            case "scan": return (try await PassportScanner.scan(from: presenter), nil)
            case "save": return (try await vault.save(body["value"] ?? ""), nil)
            case "unlock": return (try await vault.unlock(), nil)
            case "erase": return (try await vault.erase(), nil)
            case "schedule": return (try await Malaysia.schedule(body["date"] ?? ""), nil)
            default: return (nil, "Unknown travel action.")
            }
        } catch let error as TravelError {
            return (nil, error.message)
        } catch {
            return (nil, "Could not set a local reminder. Check notification access and try again.")
        }
    }
}
