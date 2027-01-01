// This program accepts one private request over stdin. Neither credentials nor
// the random lookup ID appear in process arguments or Keychain item labels.
import Foundation
import Security
import CryptoKit

#if STORE_COMPANION
// Chrome keeps stdin open until the host replies. The legacy helper reads to EOF.
let input = nativeRequest()
#else
let input = FileHandle.standardInput.readDataToEndOfFile()
#endif
guard input.count <= 65536,
      let request = try? JSONSerialization.jsonObject(with: input) as? [String: Any],
      let slot = request["slot"] as? String, UUID(uuidString: slot) != nil else { exit(1) }
let account = Data(SHA256.hash(data: Data(slot.utf8))).base64EncodedString()
var query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "com.claramap.harness203.chatgpt",
    kSecAttrAccount as String: account
]
func reply(_ data: Data) {
    #if STORE_COMPANION
    nativeReply(data)
    #else
    FileHandle.standardOutput.write(data)
    #endif
}
switch request["op"] as? String {
case "put":
    guard let session = request["session"] as? [String: Any],
          let data = try? JSONSerialization.data(withJSONObject: session) else { exit(1) }
    let values = [kSecValueData as String: data]
    let status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
    if status == errSecItemNotFound {
        query[kSecValueData as String] = data
        guard SecItemAdd(query as CFDictionary, nil) == errSecSuccess else { exit(1) }
    } else if status != errSecSuccess { exit(1) }
    reply(Data("true".utf8))
case "get":
    query[kSecReturnData as String] = true
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecItemNotFound { reply(Data("null".utf8)) }
    else if status == errSecSuccess, let data = result as? Data { reply(data) }
    else { exit(1) }
case "delete":
    let status = SecItemDelete(query as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { exit(1) }
    reply(Data("true".utf8))
default:
    exit(1)
}
