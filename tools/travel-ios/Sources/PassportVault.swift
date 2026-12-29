import Foundation
import LocalAuthentication
import Security

// Run blocking Keychain operations off the UI thread. Creating the vault does no I/O.
actor PassportVault {
    private let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "sg.offline.travel.passport",
        kSecAttrAccount as String: "owner",
        kSecAttrSynchronizable as String: false
    ]

    func save(_ value: String) throws -> String {
        let data = Data(value.utf8)
        guard data.count <= 2048,
              let fields = try? JSONSerialization.jsonObject(with: data) as? [String: String],
              Set(fields.keys) == ["name", "number", "nationality", "birth", "expiry", "sex"],
              fields.values.allSatisfy({ !$0.isEmpty }) else {
            throw TravelError("Check the six passport fields before saving.")
        }
        guard let access = SecAccessControlCreateWithFlags(
            nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .userPresence, nil
        ) else { throw TravelError("Device authentication is unavailable.") }
        var query = item
        query[kSecAttrAccessControl as String] = access
        query[kSecValueData as String] = data
        switch SecItemAdd(query as CFDictionary, nil) {
        case errSecSuccess: return "Passport saved in this iPhone’s Keychain."
        case errSecDuplicateItem: throw TravelError("Erase the saved passport before replacing it.")
        default: throw TravelError("Could not save. Set a device passcode and try again.")
        }
    }

    func unlock() throws -> String {
        let context = LAContext()
        context.localizedReason = "Unlock your saved passport."
        var query = item
        query[kSecUseAuthenticationContext as String] = context
        query[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { throw TravelError("No saved passport on this iPhone.") }
        guard status == errSecSuccess, let data = result as? Data,
              let value = String(data: data, encoding: .utf8) else {
            throw TravelError("Passport not unlocked. Try authenticating again.")
        }
        return value
    }

    func erase() async throws -> String {
        // Keychain ACLs protect reads; require authentication explicitly for deletion too.
        let context = LAContext()
        let allowed = try? await context.evaluatePolicy(.deviceOwnerAuthentication,
                                                         localizedReason: "Erase your saved passport.")
        guard allowed == true else { throw TravelError("Authentication required. Nothing erased.") }
        var query = item
        query[kSecUseAuthenticationContext as String] = context
        switch SecItemDelete(query as CFDictionary) {
        case errSecSuccess: return "Saved passport erased."
        case errSecItemNotFound: return "No saved passport on this iPhone."
        default: throw TravelError("Could not erase the saved passport.")
        }
    }
}
