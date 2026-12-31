// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "glassform",
    platforms: [.macOS(.v13), .iOS(.v16)],
    products: [.library(name: "Glassform", targets: ["Glassform"])],
    targets: [
        .target(name: "Glassform", path: "ports/swift/Sources/Glassform"),
        .executableTarget(name: "glassform-scenes", dependencies: ["Glassform"], path: "ports/swift/Examples/Scenes"),
    ]
)
