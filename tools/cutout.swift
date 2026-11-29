// Usage: swift cutout.swift <outDir> <in1> [in2 ...]
// For each input writes: <outDir>/<name>.cut.png (RGBA, foreground only) and <outDir>/<name>.labels.png (instance label map ×40)
import Foundation
import Vision
import CoreImage
import CoreVideo
import AppKit

let args = CommandLine.arguments
guard args.count >= 3 else { print("usage"); exit(1) }
let outDir = args[1]
let ctx = CIContext()
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!

for inPath in args[2...] {
    let name = URL(fileURLWithPath: inPath).deletingPathExtension().lastPathComponent
    guard let ci = CIImage(contentsOf: URL(fileURLWithPath: inPath), options: [.applyOrientationProperty: true]) else { print("ERR load \(inPath)"); continue }
    let req = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(ciImage: ci, options: [:])
    do {
        try handler.perform([req])
        guard let res = req.results?.first else { print("NORES \(name)"); continue }
        let masked = try res.generateMaskedImage(ofInstances: res.allInstances, from: handler, croppedToInstancesExtent: false)
        let out = CIImage(cvPixelBuffer: masked)
        try ctx.writePNGRepresentation(of: out, to: URL(fileURLWithPath: "\(outDir)/\(name).cut.png"), format: .RGBA8, colorSpace: srgb)
        // label map
        let pb = res.instanceMask
        CVPixelBufferLockBaseAddress(pb, .readOnly)
        let w = CVPixelBufferGetWidth(pb), h = CVPixelBufferGetHeight(pb)
        let bpr = CVPixelBufferGetBytesPerRow(pb)
        let base = CVPixelBufferGetBaseAddress(pb)!.assumingMemoryBound(to: UInt8.self)
        var data = [UInt8](repeating: 0, count: w*h)
        var maxLabel: UInt8 = 0
        for y in 0..<h { for x in 0..<w { let v = base[y*bpr + x]; data[y*w+x] = v; if v > maxLabel { maxLabel = v } } }
        CVPixelBufferUnlockBaseAddress(pb, .readOnly)
        let cs = CGColorSpaceCreateDeviceGray()
        let prov = CGDataProvider(data: Data(data) as CFData)!
        let cg = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: w, space: cs, bitmapInfo: CGBitmapInfo(rawValue: 0), provider: prov, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
        let rep = NSBitmapImageRep(cgImage: cg)
        try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(outDir)/\(name).labels.png"))
        print("OK \(name) instances=\(res.allInstances.count) labelsize=\(w)x\(h) maxLabel=\(maxLabel)")
    } catch { print("ERR \(name): \(error)") }
}
