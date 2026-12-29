import Foundation

// This extension runs solely in Safari. It has no channel into the app or its Keychain.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        context.cancelRequest(withError: CocoaError(.featureUnsupported))
    }
}
