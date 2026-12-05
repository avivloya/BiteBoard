package expo.modules.videojoin

import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

// Joins clips filmed one after another (for example front camera, then back camera) into one
// 1080x1920 portrait video. Each clip is turned upright and scaled to fill the frame.
@OptIn(markerClass = [UnstableApi::class])
class VideoJoinModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("VideoJoin")

    AsyncFunction("join") { uris: List<String>, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject(CodedException("ERR_VIDEO_JOIN", "The app isn't ready", null))
        return@AsyncFunction
      }
      val out = File(context.cacheDir, "chompo-join-${System.currentTimeMillis()}.mp4")
      val fill = Presentation.createForWidthAndHeight(1080, 1920, Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP)
      val items = uris.map { uri ->
        EditedMediaItem.Builder(MediaItem.fromUri(if (uri.startsWith("file:") || uri.startsWith("content:")) Uri.parse(uri) else Uri.fromFile(File(uri))))
          .setEffects(Effects(listOf(), listOf(fill)))
          .build()
      }
      @Suppress("DEPRECATION")
      val composition = Composition.Builder(EditedMediaItemSequence.Builder(items).build()).build()
      // Transformer has to be started on a thread with a Looper.
      Handler(Looper.getMainLooper()).post {
        try {
          Transformer.Builder(context)
            .addListener(object : Transformer.Listener {
              override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                promise.resolve(Uri.fromFile(out).toString())
              }

              override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                promise.reject(CodedException("ERR_VIDEO_JOIN", exportException.message ?: "Couldn't join the clips", exportException))
              }
            })
            .build()
            .start(composition, out.absolutePath)
        } catch (e: Exception) {
          promise.reject(CodedException("ERR_VIDEO_JOIN", e.message ?: "Couldn't join the clips", e))
        }
      }
    }
  }
}
