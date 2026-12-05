import AVFoundation
import ExpoModulesCore

// Joins clips filmed one after another (for example front camera, then back camera) into one
// portrait video. Each clip is turned upright and scaled to fill the frame of the first clip.
public class VideoJoinModule: Module {
  public func definition() -> ModuleDefinition {
    Name("VideoJoin")

    AsyncFunction("join") { (uris: [String], promise: Promise) in
      do {
        let comp = AVMutableComposition()
        guard let video = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else {
          throw JoinError("Couldn't make the video")
        }
        let audio = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
        let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: video)
        var size = CGSize.zero
        var cursor = CMTime.zero

        for uri in uris {
          let url = uri.hasPrefix("file:") ? URL(string: uri)! : URL(fileURLWithPath: uri)
          let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
          guard let src = asset.tracks(withMediaType: .video).first else { continue }
          let range = CMTimeRange(start: .zero, duration: asset.duration)
          try video.insertTimeRange(range, of: src, at: cursor)
          if let a = asset.tracks(withMediaType: .audio).first {
            try? audio?.insertTimeRange(range, of: a, at: cursor)
          }
          // Where the clip lands once it's upright.
          let upright = CGRect(origin: .zero, size: src.naturalSize).applying(src.preferredTransform)
          let w = abs(upright.width), h = abs(upright.height)
          if size == .zero { size = CGSize(width: floor(w / 2) * 2, height: floor(h / 2) * 2) }
          let k = max(size.width / w, size.height / h)
          let t = src.preferredTransform
            .concatenating(CGAffineTransform(translationX: -upright.minX, y: -upright.minY))
            .concatenating(CGAffineTransform(scaleX: k, y: k))
            .concatenating(CGAffineTransform(translationX: (size.width - w * k) / 2, y: (size.height - h * k) / 2))
          layer.setTransform(t, at: cursor)
          cursor = CMTimeAdd(cursor, asset.duration)
        }
        if size == .zero { throw JoinError("No clips to join") }

        let instruction = AVMutableVideoCompositionInstruction()
        instruction.timeRange = CMTimeRange(start: .zero, duration: cursor)
        instruction.layerInstructions = [layer]
        let vc = AVMutableVideoComposition()
        vc.renderSize = size
        vc.frameDuration = CMTime(value: 1, timescale: 30)
        vc.instructions = [instruction]

        let out = FileManager.default.temporaryDirectory.appendingPathComponent("chompo-join-\(UUID().uuidString).mp4")
        guard let exporter = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetHighestQuality) else {
          throw JoinError("Couldn't save the video")
        }
        exporter.outputURL = out
        exporter.outputFileType = .mp4
        exporter.videoComposition = vc
        exporter.shouldOptimizeForNetworkUse = true
        exporter.exportAsynchronously {
          if exporter.status == .completed {
            promise.resolve(out.absoluteString)
          } else {
            promise.reject("ERR_VIDEO_JOIN", exporter.error?.localizedDescription ?? "Couldn't join the clips")
          }
        }
      } catch {
        promise.reject("ERR_VIDEO_JOIN", error.localizedDescription)
      }
    }
  }
}

struct JoinError: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}
