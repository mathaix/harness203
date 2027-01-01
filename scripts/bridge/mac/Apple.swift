// Dedicated one-request native host. No Keychain, network, OAuth or action
// execution. Only Chrome's Store origin can send a frame through readFrame().
import Foundation
import FoundationModels

@main
struct AppleModel {
    static func main() async {
        let frame = readFrame()
        guard let request = try? JSONSerialization.jsonObject(with: frame) as? [String: Any],
              let op = request["op"] as? String,
              (op == "status" && request.count == 1) ||
              (op == "generate" && Set(request.keys) == ["op", "instructions", "prompt", "tools"])
        else { exit(1) }

        let model = SystemLanguageModel.default
        switch model.availability {
        case .available: break
        case .unavailable(.appleIntelligenceNotEnabled): send(["error": "disabled"]); return
        case .unavailable(.modelNotReady): send(["error": "preparing"]); return
        default: send(["error": "unavailable"]); return
        }
        if op == "status" { send(["available": true]); return }
        guard let instructions = request["instructions"] as? String,
              let prompt = request["prompt"] as? String, !prompt.isEmpty,
              let tools = request["tools"] as? [String], tools.count <= 128,
              tools.allSatisfy({ !$0.isEmpty && $0.utf8.count <= 256 && $0 != "answer" }),
              Set(tools).count == tools.count else { exit(1) }

        let session = LanguageModelSession(model: model, instructions: instructions)
        do {
            if tools.isEmpty {
                let reply = try await session.respond(to: prompt)
                send(["text": reply.content])
            } else {
                // A generated decision is data. The extension checks it against
                // the current tool set before the normal approval path.
                let root = DynamicGenerationSchema(name: "Decision", properties: [
                    .init(name: "name", description: "Choose answer to respond, or a tool to request.",
                          schema: .init(name: "Choice", anyOf: ["answer"] + tools)),
                    .init(name: "text", description: "The response, or tool arguments as a JSON object string.",
                          schema: .init(type: String.self)),
                ])
                let schema = try GenerationSchema(root: root, dependencies: [])
                let reply = try await session.respond(to: prompt, schema: schema)
                send(["text": reply.content.jsonString])
            }
        } catch LanguageModelSession.GenerationError.exceededContextWindowSize {
            send(["error": "context"])
        } catch LanguageModelSession.GenerationError.guardrailViolation,
                LanguageModelSession.GenerationError.refusal {
            send(["error": "refused"])
        } catch LanguageModelSession.GenerationError.unsupportedLanguageOrLocale {
            send(["error": "language"])
        } catch {
            send(["error": "generation"])
        }
    }
}
