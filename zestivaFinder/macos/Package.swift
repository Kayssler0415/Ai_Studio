// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "OrangeFinder",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .executable(
            name: "OrangeFinder",
            targets: ["OrangeFinder"]
        )
    ],
    targets: [
        .executableTarget(
            name: "OrangeFinder",
            path: "OrangeFinder",
            resources: [
                .process("Resources")
            ],
            swiftSettings: [
                .swiftLanguageMode(.v6)
            ]
        )
    ]
)
