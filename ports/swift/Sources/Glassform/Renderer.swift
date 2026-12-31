import Foundation
import CoreGraphics
import Metal
import MetalPerformanceShaders

public struct GlassformError: Error, CustomStringConvertible {
    public let description: String
}

/// One rounded rectangle of glass, in points from the top left of the backdrop.
public struct GlassShape {
    public enum Variant { case regular, clear }

    public var rect: CGRect
    /// At most half the short side, so `.infinity` gives a capsule.
    public var cornerRadius: CGFloat
    /// 0 = circular corners, 0.6 = Apple's.
    public var cornerSmoothing: CGFloat = 0.6
    public var variant = Variant.regular
    public var dark = false
    /// Red, green, blue and strength in sRGB, 0...1.
    public var tint = SIMD4<Float>.zero

    public init(rect: CGRect, cornerRadius: CGFloat = .infinity) {
        self.rect = rect
        self.cornerRadius = cornerRadius
    }
}

/// The picture behind the glass. Keeps its blurred versions, so moving glass over it is cheap.
public final class GlassBackdrop {
    fileprivate let texture: MTLTexture
    /// Pixels per point.
    public let scale: CGFloat
    private var blurred: [Float: MTLTexture] = [:]
    private let renderer: GlassRenderer

    public init(_ image: CGImage, scale: CGFloat, renderer: GlassRenderer) throws {
        guard scale > 0, scale.isFinite else { throw GlassformError(description: "the scale must be more than 0") }
        self.renderer = renderer
        self.scale = scale
        texture = try renderer.texture(width: image.width, height: image.height, format: .rgba8Unorm)
        var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
        try pixels.withUnsafeMutableBytes { bytes in
            guard let context = CGContext(
                data: bytes.baseAddress, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4,
                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else { throw GlassformError(description: "cannot read the backdrop") }
            context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
            texture.replace(region: MTLRegionMake2D(0, 0, image.width, image.height), mipmapLevel: 0, withBytes: bytes.baseAddress!, bytesPerRow: image.width * 4)
        }
    }

    /// `sigma` in points.
    fileprivate func blur(_ sigma: Float, in commands: MTLCommandBuffer) throws -> MTLTexture {
        if sigma <= 0 { return texture }
        if let done = blurred[sigma] { return done }
        // Half floats: the face curve makes the steps of 8 bits visible.
        let result = try renderer.texture(width: texture.width, height: texture.height, format: .rgba16Float)
        let filter = MPSImageGaussianBlur(device: renderer.device, sigma: sigma * Float(scale))
        filter.edgeMode = .clamp
        filter.encode(commandBuffer: commands, sourceTexture: texture, destinationTexture: result)
        blurred[sigma] = result
        return result
    }
}

/// Draws glass with Metal. The shader is compiled when the renderer is made.
public final class GlassRenderer {
    /// Space around the glass, in points, that its shadow needs.
    public static let margin: CGFloat = 64

    let device: MTLDevice
    private let queue: MTLCommandQueue
    private let light: MTLRenderPipelineState
    private let dark: MTLRenderPipelineState
    private let clear: MTLRenderPipelineState

    public init(device: MTLDevice? = MTLCreateSystemDefaultDevice()) throws {
        guard let device, let queue = device.makeCommandQueue() else { throw GlassformError(description: "Metal is not available") }
        self.device = device
        self.queue = queue
        func pipeline(_ recipe: String) throws -> MTLRenderPipelineState {
            let library = try device.makeLibrary(source: "#include <metal_stdlib>\nusing namespace metal;\n" + recipe + Shaders.body, options: nil)
            let descriptor = MTLRenderPipelineDescriptor()
            descriptor.vertexFunction = library.makeFunction(name: "glassVertex")
            descriptor.fragmentFunction = library.makeFunction(name: "glassFragment")
            descriptor.colorAttachments[0].pixelFormat = .rgba8Unorm
            return try device.makeRenderPipelineState(descriptor: descriptor)
        }
        light = try pipeline(Shaders.regularLight)
        dark = try pipeline(Shaders.regularDark)
        clear = try pipeline(Shaders.clear)
    }

    /// Draws a shape with `margin` around it, to lay over the backdrop. Outside the glass only its shadow is opaque.
    public func render(_ shape: GlassShape, over backdrop: GlassBackdrop) throws -> CGImage {
        let scale = backdrop.scale
        let frame = shape.rect.insetBy(dx: -Self.margin, dy: -Self.margin)
        let width = Int((frame.width * scale).rounded()), height = Int((frame.height * scale).rounded())
        guard shape.rect.width > 0, shape.rect.height > 0, shape.cornerRadius >= 0, width <= 16384, height <= 16384 else {
            throw GlassformError(description: "the glass must have a size, and be no larger than 16384 pixels")
        }
        guard let commands = queue.makeCommandBuffer() else { throw GlassformError(description: "Metal is not available") }
        let (pipeline, bodyBlur, wideBlur) = switch (shape.variant, shape.dark) {
        case (.clear, _): (clear, Shaders.clearBlur.0, Shaders.clearBlur.1)
        case (_, false): (light, Shaders.regularLightBlur.0, Shaders.regularLightBlur.1)
        case (_, true): (dark, Shaders.regularDarkBlur.0, Shaders.regularDarkBlur.1)
        }
        let body = try backdrop.blur(bodyBlur, in: commands), wide = try backdrop.blur(wideBlur, in: commands)

        let target = try texture(width: width, height: height, format: .rgba8Unorm)
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = target
        pass.colorAttachments[0].loadAction = .dontCare
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { throw GlassformError(description: "Metal is not available") }
        let rect = SIMD4(Float(shape.rect.minX), Float(shape.rect.minY), Float(shape.rect.width), Float(shape.rect.height)) * Float(scale)
        var uniforms = Uniforms(
            rect: rect, tint: shape.tint, origin: SIMD2(Float(frame.minX * scale), Float(frame.minY * scale)),
            radius: Float(min(shape.cornerRadius, shape.rect.width, shape.rect.height) * scale), smoothing: Float(shape.cornerSmoothing), scale: Float(scale)
        )
        encoder.setRenderPipelineState(pipeline)
        encoder.setFragmentBytes(&uniforms, length: MemoryLayout<Uniforms>.stride, index: 0)
        encoder.setFragmentTextures([backdrop.texture, body, wide], range: 0..<3)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
        #if os(macOS)
        if target.storageMode == .managed, let blit = commands.makeBlitCommandEncoder() {
            blit.synchronize(resource: target)
            blit.endEncoding()
        }
        #endif
        commands.commit()
        commands.waitUntilCompleted()
        if let error = commands.error { throw error }

        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        target.getBytes(&pixels, bytesPerRow: width * 4, from: MTLRegionMake2D(0, 0, width, height), mipmapLevel: 0)
        guard let provider = CGDataProvider(data: Data(pixels) as CFData), let image = CGImage(
            width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent
        ) else { throw GlassformError(description: "cannot make the image") }
        return image
    }

    fileprivate func texture(width: Int, height: Int, format: MTLPixelFormat) throws -> MTLTexture {
        let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: width, height: height, mipmapped: false)
        descriptor.usage = [.shaderRead, .shaderWrite, .renderTarget]
        guard (1...16384).contains(width), (1...16384).contains(height), let texture = device.makeTexture(descriptor: descriptor) else {
            throw GlassformError(description: "cannot make a picture of \(width) by \(height) pixels")
        }
        return texture
    }
}

/// Same layout as `GlassUniforms` in the shader.
private struct Uniforms {
    var rect: SIMD4<Float>
    var tint: SIMD4<Float>
    var origin: SIMD2<Float>
    var radius: Float
    var smoothing: Float
    var scale: Float
}
