// Draws the test scenes, to compare them with Apple's glass:
//   swift run glassform-scenes fidelity/scenes.json fidelity/backgrounds out [--swiftui]
// --swiftui goes through GlassScene and liquidGlass, with GLASSFORM_FALLBACK=1 as on an older system.
import Glassform
import SwiftUI
import UniformTypeIdentifiers

struct Failure: Error { let description: String }

struct Scenes: Decodable {
    struct Scene: Decodable {
        struct Shape: Decodable { let x, y, w, h: CGFloat; let shape, variant: String; let radius: CGFloat?; let tint: String? }
        let id, appearance, background: String
        let shapes: [Shape]
    }
    let scenes: [Scene]
}

func color(_ hex: String?) -> SIMD4<Float> {
    guard let hex, let value = UInt32(hex.dropFirst(), radix: 16) else { return .zero }
    let bits = hex.count > 7 ? value : value << 8 | 0xff
    return SIMD4(Float(bits >> 24), Float(bits >> 16 & 0xff), Float(bits >> 8 & 0xff), Float(bits & 0xff)) / 255
}

struct Page: View {
    let scene: Scenes.Scene
    let image: CGImage

    var body: some View {
        GlassScene(image) {
            ForEach(Array(scene.shapes.enumerated()), id: \.offset) { _, shape in
                let tint = color(shape.tint)
                let glass = (shape.variant == "clear" ? LiquidGlass.clear : .regular)
                    .tint(shape.tint == nil ? nil : Color(.sRGB, red: Double(tint.x), green: Double(tint.y), blue: Double(tint.z), opacity: Double(tint.w)))
                Color.clear.frame(width: shape.w, height: shape.h)
                    .liquidGlass(glass, cornerRadius: shape.radius ?? .infinity)
                    .position(x: shape.x + shape.w / 2, y: shape.y + shape.h / 2)
            }
        }
        .frame(width: 360, height: 240)
        .environment(\.colorScheme, scene.appearance == "dark" ? .dark : .light)
    }
}

@MainActor func run() throws {
    let arguments = CommandLine.arguments.filter { $0 != "--swiftui" }
    guard arguments.count == 4 else { throw Failure(description: "usage: glassform-scenes scenes.json backgrounds out [--swiftui]") }
    let scenes = try JSONDecoder().decode(Scenes.self, from: Data(contentsOf: URL(fileURLWithPath: arguments[1]))).scenes
    try FileManager.default.createDirectory(atPath: arguments[3], withIntermediateDirectories: true)
    let renderer = try GlassRenderer()
    for scene in scenes where scene.shapes.count == 1 {
        let file = URL(fileURLWithPath: "\(arguments[2])/\(scene.background).png")
        guard let source = CGImageSourceCreateWithURL(file as CFURL, nil), let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
            throw Failure(description: "cannot read \(file.path)")
        }
        var result: CGImage?
        if CommandLine.arguments.contains("--swiftui") {
            let view = ImageRenderer(content: Page(scene: scene, image: image))
            view.scale = 2
            result = view.cgImage
        } else {
            let backdrop = try GlassBackdrop(image, scale: 2, renderer: renderer)
            let context = CGContext(data: nil, width: 720, height: 480, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            context.draw(image, in: CGRect(x: 0, y: 0, width: 720, height: 480))
            for shape in scene.shapes {
                var glass = GlassShape(rect: CGRect(x: shape.x, y: shape.y, width: shape.w, height: shape.h), cornerRadius: shape.radius ?? .infinity)
                glass.variant = shape.variant == "clear" ? .clear : .regular
                glass.dark = scene.appearance == "dark"
                glass.tint = color(shape.tint)
                let drawn = try renderer.render(glass, over: backdrop)
                let margin = GlassRenderer.margin
                context.draw(drawn, in: CGRect(x: (shape.x - margin) * 2, y: 480 - (shape.y - margin) * 2 - CGFloat(drawn.height), width: CGFloat(drawn.width), height: CGFloat(drawn.height)))
            }
            result = context.makeImage()
        }
        guard let result, let output = CGImageDestinationCreateWithURL(URL(fileURLWithPath: "\(arguments[3])/\(scene.id).png") as CFURL, UTType.png.identifier as CFString, 1, nil) else {
            throw Failure(description: "cannot draw \(scene.id)")
        }
        CGImageDestinationAddImage(output, result, nil)
        CGImageDestinationFinalize(output)
    }
}

try MainActor.assumeIsolated { try run() }
