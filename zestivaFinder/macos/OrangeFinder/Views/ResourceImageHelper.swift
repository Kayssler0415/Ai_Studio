import AppKit
import SwiftUI

enum ResourceImageLoader {
    static func loadImage(named name: String) -> NSImage? {
        if let url = Bundle.main.url(forResource: name, withExtension: "png"),
           let image = NSImage(contentsOf: url) {
            return image
        }
        if let image = NSImage(named: name) {
            return image
        }
        #if SWIFT_PACKAGE
        let bundleName = "OrangeFinder_OrangeFinder.bundle"
        let candidates = [
            Bundle.main.resourceURL?.appendingPathComponent(bundleName),
            Bundle.main.bundleURL.appendingPathComponent(bundleName),
        ]
        for candidate in candidates.compactMap({ $0 }) {
            if let resourceBundle = Bundle(url: candidate),
               let url = resourceBundle.url(forResource: name, withExtension: "png"),
               let image = NSImage(contentsOf: url) {
                return image
            }
        }
        #endif
        return nil
    }
}

struct FinderLogoView: View {
    var height: CGFloat = 18

    var body: some View {
        if let img = ResourceImageLoader.loadImage(named: "FinderLogo") {
            Image(nsImage: img)
                .resizable()
                .interpolation(.high)
                .aspectRatio(contentMode: .fit)
                .frame(height: height)
        } else {
            Text("Zestiva Finder")
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(Color.white)
        }
    }
}

struct BrandIconView: View {
    var size: CGFloat = 26

    var body: some View {
        if let img = ResourceImageLoader.loadImage(named: "BrandIcon") {
            Image(nsImage: img)
                .resizable()
                .interpolation(.high)
                .scaledToFit()
                .frame(width: size, height: size)
        } else {
            Image(systemName: "externaldrive.fill.badge.checkmark")
                .font(.system(size: size * 0.72, weight: .semibold))
                .foregroundStyle(Color.orange)
                .frame(width: size, height: size)
        }
    }
}

struct AppIconView: View {
    var size: CGFloat = 36

    var body: some View {
        if let img = ResourceImageLoader.loadImage(named: "AppIcon") {
            Image(nsImage: img)
                .resizable()
                .interpolation(.high)
                .scaledToFit()
                .frame(width: size, height: size)
        } else {
            BrandIconView(size: size)
        }
    }
}
