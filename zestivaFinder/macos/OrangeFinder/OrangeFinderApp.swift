import AppKit
import SwiftUI

@MainActor
final class ZestivaAppDelegate: NSObject, NSApplicationDelegate {
    var onRequestOpenMainWindow: (@MainActor () -> Void)?

    func applicationWillFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        NSApp.activate()
        configureMainWindows()
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        restoreOrOpenMainWindow(createIfMissing: true)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        restoreOrOpenMainWindow(createIfMissing: true)
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    func configureMainWindows() {
        for window in mainCandidateWindows() {
            window.isReleasedWhenClosed = false
            window.hidesOnDeactivate = false
        }
    }

    func restoreOrOpenMainWindow(createIfMissing: Bool) {
        NSApp.setActivationPolicy(.regular)
        NSApp.unhide(nil)

        let candidates = mainCandidateWindows()
        if let mainWindow = candidates.first {
            mainWindow.isReleasedWhenClosed = false
            mainWindow.hidesOnDeactivate = false
            if mainWindow.isMiniaturized {
                mainWindow.deminiaturize(nil)
            }
            mainWindow.makeKeyAndOrderFront(nil)
            mainWindow.orderFrontRegardless()
            NSApp.activate()
        } else if createIfMissing {
            onRequestOpenMainWindow?()
            NSApp.activate()
        }
    }

    private func mainCandidateWindows() -> [NSWindow] {
        NSApp.windows.filter { window in
            guard !(window is NSPanel) else { return false }
            let className = NSStringFromClass(type(of: window))
            if className.contains("StatusBar") || className.contains("Popup") {
                return false
            }
            return window.canBecomeMain || window.title == AppConstants.appName
        }
    }
}

private struct MainWindowHostView: View {
    @Environment(\.openWindow) private var openWindow
    let appDelegate: ZestivaAppDelegate

    var body: some View {
        ContentView()
            .frame(minWidth: 1120, minHeight: 720)
            .onAppear {
                appDelegate.onRequestOpenMainWindow = {
                    openWindow(id: "main")
                }
                appDelegate.configureMainWindows()
            }
    }
}

private struct WindowReopenMenuButton: View {
    @Environment(\.openWindow) private var openWindow
    let appDelegate: ZestivaAppDelegate

    var body: some View {
        Button("Zestiva Finder 메인 창 열기") {
            openWindow(id: "main")
            appDelegate.restoreOrOpenMainWindow(createIfMissing: true)
        }
        .keyboardShortcut("0", modifiers: [.command])
    }
}

@main
struct OrangeFinderApp: App {
    @NSApplicationDelegateAdaptor(ZestivaAppDelegate.self) private var appDelegate

    var body: some Scene {
        Window("Zestiva Finder", id: "main") {
            MainWindowHostView(appDelegate: appDelegate)
        }
        .defaultSize(width: 1360, height: 840)
        .commands {
            CommandGroup(after: .windowList) {
                WindowReopenMenuButton(appDelegate: appDelegate)
            }
        }
    }
}
