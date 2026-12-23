// Draws the app icon: swift scripts/make-icon.swift build/icon.png
import AppKit
let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024, bitsPerSample: 8, samplesPerPixel: 4,
  hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: r)
func box(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ rad: Double, _ c: NSColor) {
  c.setFill(); NSBezierPath(roundedRect: NSRect(x: x, y: y, width: w, height: h), xRadius: rad, yRadius: rad).fill()
}
let blue = NSColor(red: 0.12, green: 0.31, blue: 0.75, alpha: 1)
let line = NSColor(red: 0.70, green: 0.74, blue: 0.81, alpha: 1)
box(100, 100, 824, 824, 186, blue)
box(300, 212, 424, 600, 22, .white)
box(396, 716, 232, 38, 10, blue)
for y in [628.0, 472, 316] {
  box(348, y, 130, 24, 6, blue)
  box(348, y - 44, 328, 16, 6, line)
  box(348, y - 78, 264, 16, 6, line)
}
try! r.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
