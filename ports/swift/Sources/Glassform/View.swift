import SwiftUI

/// The look of the glass, like SwiftUI's own `Glass`.
public struct LiquidGlass: Equatable {
    var variant = GlassShape.Variant.regular
    var tint: Color?

    public static let regular = LiquidGlass()
    public static let clear = LiquidGlass(variant: .clear)

    public func tint(_ color: Color?) -> LiquidGlass {
        LiquidGlass(variant: variant, tint: color)
    }
}

/// Shows a picture that fills the space, with content on it that can use `liquidGlass`.
public struct GlassScene<Content: View>: View {
    private let image: CGImage
    private let content: Content
    @Environment(\.displayScale) private var scale
    @StateObject private var store = Store()

    public init(_ image: CGImage, @ViewBuilder content: () -> Content) {
        self.image = image
        self.content = content()
    }

    public var body: some View {
        GeometryReader { space in
            let picture = store.picture(image, size: space.size, scale: scale)
            ZStack {
                if let picture {
                    Image(decorative: picture.image, scale: scale)
                }
                content.environment(\.glassBackdrop, picture?.backdrop)
            }
            .frame(width: space.size.width, height: space.size.height)
            .coordinateSpace(name: GlassSpace.name)
        }
    }
}

public extension View {
    /// Puts glass behind this view: Apple's own on macOS 26, iOS 26 and newer, glassform's on older systems.
    /// There it needs a `GlassScene` around it, because an older system does not let an app read what is behind a view.
    @ViewBuilder
    func liquidGlass(_ glass: LiquidGlass = .regular, cornerRadius: CGFloat = .infinity) -> some View {
        #if compiler(>=6.2)
        if #available(macOS 26, iOS 26, *), !GlassSpace.forceFallback {
            glassEffect((glass.variant == .clear ? Glass.clear : .regular).tint(glass.tint), in: .rect(cornerRadius: min(cornerRadius, 1000)))
        } else {
            background(FallbackGlass(glass: glass, cornerRadius: cornerRadius))
        }
        #else
        background(FallbackGlass(glass: glass, cornerRadius: cornerRadius))
        #endif
    }
}

enum GlassSpace {
    static let name = "glassform"
    /// Shows the fallback on new systems too, for tests.
    static let forceFallback = ProcessInfo.processInfo.environment["GLASSFORM_FALLBACK"] != nil
    static let renderer = try? GlassRenderer()
}

private struct GlassBackdropKey: EnvironmentKey {
    static let defaultValue: GlassBackdrop? = nil
}

private extension EnvironmentValues {
    var glassBackdrop: GlassBackdrop? {
        get { self[GlassBackdropKey.self] }
        set { self[GlassBackdropKey.self] = newValue }
    }
}

/// The backdrop at the size it has on screen, made again only when that changes.
private final class Store: ObservableObject {
    struct Picture {
        let image: CGImage
        let backdrop: GlassBackdrop?
    }

    private var source: CGImage?
    private var last: Picture?

    func picture(_ source: CGImage, size: CGSize, scale: CGFloat) -> Picture? {
        let width = Int((size.width * scale).rounded()), height = Int((size.height * scale).rounded())
        if let last, self.source === source, last.image.width == width, last.image.height == height { return last }
        guard width > 0, height > 0, let context = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return nil }
        context.interpolationQuality = .high
        let fill = max(CGFloat(width) / CGFloat(source.width), CGFloat(height) / CGFloat(source.height))
        let drawn = CGSize(width: CGFloat(source.width) * fill, height: CGFloat(source.height) * fill)
        context.draw(source, in: CGRect(x: (CGFloat(width) - drawn.width) / 2, y: (CGFloat(height) - drawn.height) / 2, width: drawn.width, height: drawn.height))
        guard let image = context.makeImage() else { return nil }
        self.source = source
        last = Picture(image: image, backdrop: GlassSpace.renderer.flatMap { try? GlassBackdrop(image, scale: scale, renderer: $0) })
        return last
    }
}

private struct FallbackGlass: View {
    let glass: LiquidGlass
    let cornerRadius: CGFloat
    @Environment(\.glassBackdrop) private var backdrop
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    var body: some View {
        GeometryReader { space in
            if !reduceTransparency, let backdrop, let image = try? GlassSpace.renderer?.render(shape(space.frame(in: .named(GlassSpace.name))), over: backdrop) {
                Image(decorative: image, scale: backdrop.scale)
                    .offset(x: -GlassRenderer.margin, y: -GlassRenderer.margin)
                    .allowsHitTesting(false)
            } else {
                let radius = min(cornerRadius, min(space.size.width, space.size.height) / 2)
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .fill(colorScheme == .dark ? Color(white: 0.13) : Color(white: 0.96))
                    .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).fill(glass.tint ?? .clear))
            }
        }
    }

    private func shape(_ frame: CGRect) -> GlassShape {
        var shape = GlassShape(rect: frame, cornerRadius: cornerRadius)
        shape.variant = glass.variant
        shape.dark = colorScheme == .dark
        if let tint = glass.tint { shape.tint = tint.components }
        return shape
    }
}

private extension Color {
    var components: SIMD4<Float> {
        #if canImport(AppKit)
        guard let color = NSColor(self).usingColorSpace(.sRGB) else { return .zero }
        return SIMD4(Float(color.redComponent), Float(color.greenComponent), Float(color.blueComponent), Float(color.alphaComponent))
        #else
        var (red, green, blue, alpha) = (CGFloat.zero, CGFloat.zero, CGFloat.zero, CGFloat.zero)
        UIColor(self).getRed(&red, green: &green, blue: &blue, alpha: &alpha)
        return SIMD4(Float(red), Float(green), Float(blue), Float(alpha))
        #endif
    }
}
