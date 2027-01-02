// The panel owns PKCE, token exchange and account verification. This listener
// accepts a single redirect on an ephemeral IPv4 loopback port.
import Foundation
import Network

final class Callback {
    private let state: String
    private let client: String?
    private let listener: NWListener
    private var host = ""
    private var finished = false
    private var connections = 0
    // Cookies on 127.0.0.1 are shared across ports. Read through the end
    // of the headers so a second Host field cannot slip past validation.
    private let headerLimit = 64 * 1024

    init(state: String, client: String?) {
        self.state = state
        self.client = client
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: .any)
        guard let listener = try? NWListener(using: parameters) else { exit(1) }
        self.listener = listener
    }

    func run() -> Never {
        // A disconnected Chrome port cancels sign-in even if no callback arrives.
        let input = DispatchSource.makeReadSource(fileDescriptor: STDIN_FILENO, queue: .main)
        input.setEventHandler { exit(0) }
        input.activate()
        DispatchQueue.main.asyncAfter(deadline: .now() + 600) {
            if !self.finished { send(["error": "timeout"]) }
            exit(0)
        }
        listener.stateUpdateHandler = { status in
            switch status {
            case .ready:
                guard self.host.isEmpty, let port = self.listener.port else { return }
                self.host = "127.0.0.1:\(port.rawValue)"
                send(["redirect": "http://\(self.host)/auth/callback"])
            case .failed, .waiting: exit(1)
            default: break
            }
        }
        listener.newConnectionHandler = { connection in
            guard !self.finished, self.connections < 8 else { connection.cancel(); return }
            self.connections += 1
            connection.stateUpdateHandler = { status in
                if case .cancelled = status { self.connections -= 1 }
            }
            connection.start(queue: .main)
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { connection.cancel() }
            self.receive(connection, Data())
        }
        listener.start(queue: .main)
        withExtendedLifetime(input) { dispatchMain() }
    }

    private func receive(_ connection: NWConnection, _ partial: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: headerLimit - partial.count) { data, _, done, error in
            guard let data, error == nil, !self.finished else { connection.cancel(); return }
            let buffer = partial + data
            if let end = buffer.range(of: Data("\r\n\r\n".utf8)) {
                let header = String(decoding: buffer[..<end.lowerBound], as: UTF8.self)
                self.handle(connection, header)
            } else if buffer.count >= self.headerLimit {
                // Keep listening for a valid callback after a rejected request.
                self.respond(connection, nil, oversized: true)
            } else if !done {
                self.receive(connection, buffer)
            } else {
                connection.cancel()
            }
        }
    }

    private func handle(_ connection: NWConnection, _ header: String) {
        let lines = header.components(separatedBy: "\r\n")
        let parts = lines[0].components(separatedBy: " ")
        let hosts = lines.dropFirst().filter { $0.lowercased().hasPrefix("host:") }
        guard parts.count == 3, parts[0] == "GET", parts[2] == "HTTP/1.1",
              parts[1].hasPrefix("/auth/callback?"), !parts[1].contains("#"),
              hosts.count == 1, hosts[0].dropFirst(5).trimmingCharacters(in: .whitespaces) == host,
              let query = URLComponents(string: parts[1].replacingOccurrences(of: "+", with: "%20"))?.queryItems
        else { respond(connection, nil); return }

        func has(_ key: String) -> Bool { query.contains { $0.name == key } }
        func one(_ key: String) -> String? {
            let values = query.filter { $0.name == key }
            return values.count == 1 ? values[0].value : nil
        }
        // A stale or duplicate state cannot terminate the current attempt.
        guard one("state") == state else { respond(connection, nil); return }
        finished = true
        listener.cancel()
        let issued = has("client_id") ? one("client_id") : client
        guard !has("error"), !has("iss") || one("iss") == "https://auth.openai.com",
              let code = one("code"), !code.isEmpty, let id = issued, !id.isEmpty,
              id != "dynamic_agent_client", client == nil || id == client
        else { respond(connection, ["error": true]); return }
        respond(connection, ["code": code, "clientId": id])
    }

    private func respond(_ connection: NWConnection, _ result: [String: Any]?, oversized: Bool = false) {
        let success = result?["code"] != nil
        let status = oversized ? "431 Request Header Fields Too Large" : (success ? "200 OK" : "400 Bad Request")
        let text = success ? "Return to Harness203 to finish signing in." : "Sign-in was not completed."
        let headers = ["HTTP/1.1 " + status, "Connection: close", "Cache-Control: no-store",
                       "Referrer-Policy: no-referrer", "Content-Type: text/plain; charset=utf-8",
                       "Content-Length: \(text.utf8.count)", "", text]
        connection.send(content: Data(headers.joined(separator: "\r\n").utf8), completion: .contentProcessed { _ in
            connection.cancel()
            if let result { send(result); exit(0) }
        })
    }
}
