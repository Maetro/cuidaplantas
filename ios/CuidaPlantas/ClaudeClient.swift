import Foundation

/// Una planta ya registrada, con su última foto y notas, para que la IA pueda reconocerla.
struct Candidate {
    let id: Int
    let name: String
    let species: String
    let photoFile: String?
    let history: String
}

struct Analysis: Equatable {
    var plantId: Int?
    var isPlant: Bool
    var species: String
    var suggestedName: String
    var intervalDays: Int?
    var answer: String
}

struct ClaudeError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

struct ClaudeClient {
    static let defaultModel = "claude-sonnet-5-6"
    let apiKey: String
    var model = ClaudeClient.defaultModel

    /// `candidates` usa ids 1, 2, 3… (índice + 1) para poder devolver cuál es la planta reconocida.
    func analyze(photoFile: String?, question: String, candidates: [Candidate], identify: Bool) async throws -> Analysis {
        var content: [[String: Any]] = []
        for c in candidates {
            let bytes = c.photoFile.flatMap { PhotoStore.jpegForAPI($0, maxSide: 512) }
            var t = "Planta registrada id=\(c.id), nombre \"\(c.name)\""
            if !c.species.isEmpty { t += ", especie \(c.species)" }
            if !c.history.isEmpty { t += ". Historial reciente:\n\(c.history)" }
            t += bytes != nil ? ". Su última foto:" : ". (Sin foto.)"
            content.append(Self.text(t))
            if let bytes { content.append(Self.image(bytes)) }
        }
        let photo = photoFile.flatMap { PhotoStore.jpegForAPI($0) }
        content.append(Self.text(photo != nil ? "Foto nueva que acaba de hacer el usuario:" : "El usuario no ha enviado foto."))
        if let photo { content.append(Self.image(photo)) }
        let q = question.trimmingCharacters(in: .whitespacesAndNewlines)
        content.append(Self.text("Pregunta del usuario: " + (q.isEmpty ? "(ninguna, solo quiere revisar la planta)" : q)))

        let body: [String: Any] = [
            "model": model,
            "max_tokens": 1024,
            "system": Self.systemPrompt(identify: identify),
            "messages": [["role": "user", "content": content]],
        ]
        var request = URLRequest(url: URL(string: "https://api.anthropic.com/v1/messages")!)
        request.httpMethod = "POST"
        request.timeoutInterval = 90
        request.setValue(apiKey, forHTTPHeaderField: "x-api-key")
        request.setValue("2023-06-01", forHTTPHeaderField: "anthropic-version")
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let data: Data, response: URLResponse
        do { (data, response) = try await URLSession.shared.data(for: request) }
        catch { throw ClaudeError(message: "No hay conexión con internet.") }
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            switch code {
            case 401: throw ClaudeError(message: "La clave de Claude no es correcta. Revísala en Ajustes.")
            case 429: throw ClaudeError(message: "Demasiadas consultas seguidas. Espera un momento.")
            default: throw ClaudeError(message: "Error de Claude (\(code)).")
            }
        }
        return Self.parseAnalysis(Self.extractText(data))
    }

    private static func text(_ t: String) -> [String: Any] { ["type": "text", "text": t] }

    private static func image(_ jpeg: Data) -> [String: Any] {
        ["type": "image", "source": ["type": "base64", "media_type": "image/jpeg", "data": jpeg.base64EncodedString()]]
    }

    static func systemPrompt(identify: Bool) -> String {
        let mode = identify
            ? "Si te muestro plantas registradas, compara la foto nueva con ellas y di cuál es. Si no se parece a ninguna, plant_id debe ser null."
            : "La foto es de la planta registrada que se indica; plant_id es ese id."
        return """
        Eres un jardinero experto y paciente que ayuda a una persona mayor a cuidar las plantas de su casa.
        Responde siempre en español, con frases cortas y palabras sencillas, sin tecnicismos ni formato (sin Markdown, sin listas con símbolos).
        \(mode)
        Si algo es grave (plaga, podredumbre), dilo con claridad pero con calma.
        Contesta SOLO con un objeto JSON, sin texto antes ni después, con estos campos:
        {"plant_id": número o null, "is_plant": true/false, "species": "nombre común y científico si lo sabes", "suggested_name": "nombre corto y cariñoso, por ejemplo Monstera", "watering_interval_days": número de días entre riegos en primavera u otoño, "answer": "respuesta a la pregunta y estado de la planta, máximo 5 frases"}
        """
    }

    static func extractText(_ raw: Data) -> String {
        guard let json = try? JSONSerialization.jsonObject(with: raw) as? [String: Any],
              let content = json["content"] as? [[String: Any]] else { return "" }
        return content.compactMap { $0["type"] as? String == "text" ? $0["text"] as? String : nil }.joined()
    }

    static func parseAnalysis(_ text: String) -> Analysis {
        let fallback = Analysis(plantId: nil, isPlant: true, species: "", suggestedName: "", intervalDays: nil,
                                answer: text.trimmingCharacters(in: .whitespacesAndNewlines))
        guard let start = text.firstIndex(of: "{"), let end = text.lastIndex(of: "}"), start < end,
              let json = try? JSONSerialization.jsonObject(with: Data(text[start...end].utf8)) as? [String: Any]
        else { return fallback }
        let interval = (json["watering_interval_days"] as? NSNumber)?.intValue
        return Analysis(
            plantId: (json["plant_id"] as? NSNumber).map(\.intValue).flatMap { $0 >= 0 ? $0 : nil },
            isPlant: json["is_plant"] as? Bool ?? true,
            species: json["species"] as? String ?? "",
            suggestedName: json["suggested_name"] as? String ?? "",
            intervalDays: interval.flatMap { (1...60).contains($0) ? $0 : nil },
            answer: (json["answer"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        )
    }
}
