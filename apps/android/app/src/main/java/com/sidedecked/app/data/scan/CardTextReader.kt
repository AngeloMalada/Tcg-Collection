package com.sidedecked.app.data.scan

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import androidx.core.graphics.drawable.toBitmap
import coil.imageLoader
import coil.request.CachePolicy
import coil.request.ErrorResult
import coil.request.ImageRequest
import coil.request.SuccessResult
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.sidedecked.app.data.remote.ApiTextLine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine

/** Reads the text on pictures of a card. */
interface CardTextReader {
    suspend fun read(picture: Bitmap): List<ApiTextLine>
    suspend fun read(photo: Uri): List<ApiTextLine>
}

/** Reads on the device, also without a connection; photos never leave it. */
class MlKitCardTextReader(private val context: Context) : CardTextReader {

    private val recognizer: TextRecognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

    override suspend fun read(photo: Uri): List<ApiTextLine> {
        // Coil turns the photo the right way up. Set codes stay readable at this size.
        val request = ImageRequest.Builder(context)
            .data(photo)
            .size(MAX_SIDE)
            .allowHardware(false)
            .memoryCachePolicy(CachePolicy.DISABLED)
            .build()
        val bitmap = when (val result = context.imageLoader.execute(request)) {
            is SuccessResult -> result.drawable.toBitmap()
            is ErrorResult -> throw result.throwable
        }
        return read(bitmap)
    }

    override suspend fun read(picture: Bitmap): List<ApiTextLine> =
        recognize(InputImage.fromBitmap(picture, 0)).textBlocks.flatMap { it.lines }.mapNotNull { line ->
            line.boundingBox?.let { box ->
                ApiTextLine(line.text, box.left.toFloat(), box.exactCenterY(), box.height().toFloat())
            }
        }

    private suspend fun recognize(image: InputImage): Text = suspendCancellableCoroutine { continuation ->
        recognizer.process(image)
            .addOnSuccessListener { continuation.resume(it) }
            .addOnFailureListener { continuation.resumeWithException(it) }
    }

    private companion object {
        const val MAX_SIDE = 2400
    }
}
