import UIKit

/// Fotos guardadas en la carpeta privada de la app.
enum PhotoStore {
    static var directory: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let dir = base.appendingPathComponent("photos", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static func url(_ file: String) -> URL { directory.appendingPathComponent(file) }

    /// Guarda la foto reducida a 1280 px y bien girada. Devuelve el nombre del archivo.
    static func save(_ image: UIImage) -> String? {
        guard let data = resized(image, maxSide: 1280).jpegData(compressionQuality: 0.85) else { return nil }
        return saveData(data)
    }

    static func saveData(_ data: Data) -> String? {
        let name = "\(UUID().uuidString).jpg"
        do { try data.write(to: url(name), options: .atomic); return name } catch { return nil }
    }

    static func load(_ file: String) -> UIImage? { UIImage(contentsOfFile: url(file).path) }

    static func data(_ file: String) -> Data? { try? Data(contentsOf: url(file)) }

    static func delete(_ file: String) { try? FileManager.default.removeItem(at: url(file)) }

    /// JPEG de como mucho `maxSide` px para enviar a la IA.
    static func jpegForAPI(_ file: String, maxSide: CGFloat = 1024) -> Data? {
        guard let img = load(file) else { return nil }
        return resized(img, maxSide: maxSide).jpegData(compressionQuality: 0.8)
    }

    /// Redibuja la imagen (aplica la orientación EXIF) con el lado mayor limitado a `maxSide`.
    static func resized(_ image: UIImage, maxSide: CGFloat) -> UIImage {
        let longest = max(image.size.width, image.size.height)
        let scale = min(1, maxSide / longest)
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }
}
