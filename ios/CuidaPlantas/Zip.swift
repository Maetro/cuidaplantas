import Foundation
import Compression

/// Lector y escritor mínimo de .zip (sin dependencias). Escribe sin comprimir; lee sin comprimir y con deflate.
enum Zip {
    struct ZipError: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    // MARK: CRC32

    private static let table: [UInt32] = (0..<256).map { i -> UInt32 in
        var c = UInt32(i)
        for _ in 0..<8 { c = (c & 1) != 0 ? (0xEDB88320 ^ (c >> 1)) : (c >> 1) }
        return c
    }

    static func crc32(_ data: Data) -> UInt32 {
        var c: UInt32 = 0xFFFFFFFF
        for b in data { c = table[Int((c ^ UInt32(b)) & 0xFF)] ^ (c >> 8) }
        return c ^ 0xFFFFFFFF
    }

    // MARK: Escribir

    static func write(_ files: [(name: String, data: Data)]) -> Data {
        var out = Data()
        var central = Data()
        for f in files {
            let name = Data(f.name.utf8)
            let crc = crc32(f.data)
            let offset = UInt32(out.count)
            out.u32(0x04034b50); out.u16(20); out.u16(0x0800); out.u16(0); out.u16(0); out.u16(0x21)
            out.u32(crc); out.u32(UInt32(f.data.count)); out.u32(UInt32(f.data.count))
            out.u16(UInt16(name.count)); out.u16(0)
            out.append(name); out.append(f.data)

            central.u32(0x02014b50); central.u16(20); central.u16(20); central.u16(0x0800); central.u16(0)
            central.u16(0); central.u16(0x21)
            central.u32(crc); central.u32(UInt32(f.data.count)); central.u32(UInt32(f.data.count))
            central.u16(UInt16(name.count)); central.u16(0); central.u16(0); central.u16(0); central.u16(0)
            central.u32(0); central.u32(offset)
            central.append(name)
        }
        let start = UInt32(out.count)
        out.append(central)
        out.u32(0x06054b50); out.u16(0); out.u16(0)
        out.u16(UInt16(files.count)); out.u16(UInt16(files.count))
        out.u32(UInt32(central.count)); out.u32(start); out.u16(0)
        return out
    }

    // MARK: Leer

    static func read(_ zip: Data) throws -> [String: Data] {
        let bytes = [UInt8](zip)
        guard bytes.count >= 22 else { throw ZipError(message: "El archivo no es una copia válida.") }
        var eocd = -1
        var i = bytes.count - 22
        while i >= max(0, bytes.count - 22 - 65535) {
            if bytes[i] == 0x50, bytes[i + 1] == 0x4b, bytes[i + 2] == 5, bytes[i + 3] == 6 { eocd = i; break }
            i -= 1
        }
        guard eocd >= 0 else { throw ZipError(message: "El archivo no es una copia válida.") }
        let count = Int(u16(bytes, eocd + 10))
        var p = Int(u32(bytes, eocd + 16))
        var result: [String: Data] = [:]
        for _ in 0..<count {
            guard p + 46 <= bytes.count, u32(bytes, p) == 0x02014b50 else { throw ZipError(message: "El archivo está dañado.") }
            let method = u16(bytes, p + 10)
            let csize = Int(u32(bytes, p + 20))
            let usize = Int(u32(bytes, p + 24))
            let nlen = Int(u16(bytes, p + 28)), elen = Int(u16(bytes, p + 30)), clen = Int(u16(bytes, p + 32))
            let local = Int(u32(bytes, p + 42))
            guard p + 46 + nlen <= bytes.count else { throw ZipError(message: "El archivo está dañado.") }
            let name = String(decoding: bytes[(p + 46)..<(p + 46 + nlen)], as: UTF8.self)
            p += 46 + nlen + elen + clen
            guard local + 30 <= bytes.count, u32(bytes, local) == 0x04034b50 else { throw ZipError(message: "El archivo está dañado.") }
            let start = local + 30 + Int(u16(bytes, local + 26)) + Int(u16(bytes, local + 28))
            guard start + csize <= bytes.count else { throw ZipError(message: "El archivo está dañado.") }
            if name.hasSuffix("/") { continue }
            let raw = Data(bytes[start..<(start + csize)])
            switch method {
            case 0: result[name] = raw
            case 8: result[name] = try inflate(raw, size: usize)
            default: throw ZipError(message: "El archivo usa una compresión que no entiendo.")
            }
        }
        return result
    }

    private static func inflate(_ data: Data, size: Int) throws -> Data {
        if size == 0 { return Data() }
        var out = [UInt8](repeating: 0, count: size)
        let n = data.withUnsafeBytes { src -> Int in
            out.withUnsafeMutableBytes { dst -> Int in
                guard let s = src.bindMemory(to: UInt8.self).baseAddress, let d = dst.bindMemory(to: UInt8.self).baseAddress else { return 0 }
                return compression_decode_buffer(d, size, s, data.count, nil, COMPRESSION_ZLIB)
            }
        }
        guard n == size else { throw ZipError(message: "El archivo está dañado.") }
        return Data(out)
    }

    private static func u16(_ b: [UInt8], _ i: Int) -> UInt16 { UInt16(b[i]) | UInt16(b[i + 1]) << 8 }
    private static func u32(_ b: [UInt8], _ i: Int) -> UInt32 {
        UInt32(b[i]) | UInt32(b[i + 1]) << 8 | UInt32(b[i + 2]) << 16 | UInt32(b[i + 3]) << 24
    }
}

private extension Data {
    mutating func u16(_ v: UInt16) { append(UInt8(v & 0xFF)); append(UInt8(v >> 8)) }
    mutating func u32(_ v: UInt32) { u16(UInt16(v & 0xFFFF)); u16(UInt16(v >> 16)) }
}
