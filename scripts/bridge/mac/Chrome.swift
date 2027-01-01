// One Chrome native messaging request per process, using the Store panel's
// existing protocol. Never send diagnostics, arguments or secrets to stderr.
import Foundation

private let origin = "chrome-extension://hpheplhncejknajfdemooicnoafnligl/"

private func readExactly(_ count: Int) -> Data {
    var result = Data()
    while result.count < count {
        guard let part = try? FileHandle.standardInput.read(upToCount: count - result.count),
              !part.isEmpty else { exit(1) }
        result.append(part)
    }
    return result
}

func readFrame() -> Data {
    guard CommandLine.arguments.dropFirst().first == origin else { exit(1) }
    signal(SIGPIPE, SIG_IGN)
    let length = readExactly(4).reversed().reduce(0) { $0 * 256 + Int($1) }
    guard (1...65536).contains(length) else { exit(1) }
    return readExactly(length)
}

#if STORE_COMPANION
func nativeRequest() -> Data {
    let body = readFrame()
    guard let request = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
          let op = request["op"] as? String else { exit(1) }
    if op == "login" {
        guard let state = request["state"] as? String,
              (32...128).contains(state.utf8.count),
              state.utf8.allSatisfy({ (65...90).contains($0) || (97...122).contains($0)
                  || (48...57).contains($0) || $0 == 45 || $0 == 95 }) else { exit(1) }
        let client = request["clientId"] as? String
        if let id = request["clientId"], !(id is NSNull) {
            guard let client, !client.isEmpty, client != "dynamic_agent_client" else { exit(1) }
        }
        Callback(state: state, client: client).run()
    }
    guard ["get", "put", "delete"].contains(op) else { exit(1) }
    return body
}

#endif

func send(_ reply: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: reply), data.count <= 1_048_576 else { exit(1) }
    var length = UInt32(data.count).littleEndian
    var frame = withUnsafeBytes(of: &length) { Data($0) }
    frame.append(data)
    do { try FileHandle.standardOutput.write(contentsOf: frame) } catch { exit(1) }
}

func nativeReply(_ data: Data) {
    guard let value = try? JSONSerialization.jsonObject(with: data, options: .fragmentsAllowed) else { exit(1) }
    send(["value": value])
}
