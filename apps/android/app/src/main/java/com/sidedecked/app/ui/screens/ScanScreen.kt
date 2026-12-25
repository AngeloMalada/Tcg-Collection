package com.sidedecked.app.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.Rect
import android.net.Uri
import android.provider.Settings
import android.util.Size as PixelSize
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.TorchState
import androidx.camera.view.CameraController
import androidx.camera.view.LifecycleCameraController
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.FlashlightOff
import androidx.compose.material.icons.filled.FlashlightOn
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.IconToggleButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.Observer
import coil.compose.AsyncImage
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.local.model.CardWithCollection
import com.sidedecked.app.data.remote.ApiPrinting
import com.sidedecked.app.ui.components.AnimatedCounterText
import com.sidedecked.app.ui.components.QuantityStepButton
import com.sidedecked.app.ui.components.gameAccentColor
import com.sidedecked.app.ui.components.rarityColor
import com.sidedecked.app.ui.theme.SubtleBorder
import com.sidedecked.app.ui.theme.TextMuted
import com.sidedecked.app.ui.theme.TextPrimary
import com.sidedecked.app.ui.theme.TextSecondary
import com.sidedecked.app.ui.theme.VaultAccentWhite
import com.sidedecked.app.ui.theme.VaultBackground
import com.sidedecked.app.ui.theme.VaultEmerald
import com.sidedecked.app.ui.theme.VaultSurface
import com.sidedecked.app.ui.theme.VaultSurfaceElevated
import com.sidedecked.app.ui.viewmodel.ScanState
import java.util.concurrent.Executors

/** What to hold in the frame, with an example of it. */
private fun codeHint(game: TcgGame) = when (game) {
    TcgGame.YUGIOH -> "Hold the code under the picture in the frame, like RA02-EN023."
    TcgGame.MTG -> "Hold the number and set at the bottom left in the frame, like 0123 FDN • EN."
}

/** Watches the camera for the printed code of a card, which then opens on Cardmarket to see its price. */
@Composable
fun ScanScreen(
    game: TcgGame,
    state: ScanState,
    onStart: () -> Unit,
    onStop: () -> Unit,
    /** Both are called on the thread of the camera. */
    wantsPicture: () -> Boolean,
    onPicture: (Bitmap) -> Unit,
    onPhoto: (Uri) -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp)
            .padding(top = 10.dp, bottom = bottomContentPadding)
    ) {
        CameraPanel(game, state, onStart, onStop, wantsPicture, onPicture, onPhoto)
    }
}

/** Scans one card after the other into the collection, and lists them below. */
@Composable
fun ScanToAddScreen(
    game: TcgGame,
    state: ScanState,
    added: List<CardWithCollection>,
    onBack: () -> Unit,
    onStart: () -> Unit,
    onStop: () -> Unit,
    /** Both are called on the thread of the camera. */
    wantsPicture: () -> Boolean,
    onPicture: (Bitmap) -> Unit,
    onPhoto: (Uri) -> Unit,
    /** The chosen one of [ScanState.rarities], or null. */
    onRarity: (ApiPrinting?) -> Unit,
    onAdjust: (cardId: String, delta: Int) -> Unit,
    onOpenCard: (cardId: String) -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    val haptics = LocalHapticFeedback.current
    LaunchedEffect(state.added, state.rarities) { if (state.added.isNotEmpty() || state.rarities.isNotEmpty()) haptics.performHapticFeedback(HapticFeedbackType.LongPress) }
    if (state.rarities.isNotEmpty()) RaritySheet(state.rarities, onRarity)
    Column(Modifier.fillMaxSize()) {
        Header("Scan to add", "Into your collection", TextMuted, onBack)
        // Not a lazy list: the camera would stop when scrolled out of sight.
        Column(
            modifier = Modifier
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(top = 6.dp, bottom = bottomContentPadding),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            CameraPanel(game, state, onStart, onStop, wantsPicture, onPicture, onPhoto, cameraHeight = 0.34f)
            if (added.isNotEmpty()) SectionTitle("Added just now")
            for (entry in added) key(entry.card.id) { AddedCard(entry, onAdjust, onOpenCard) }
        }
    }
}

/** Scans a Yu-Gi-Oh! card in any language and shows it in English. */
@Composable
fun EnglishCardScanner(
    state: ScanState,
    onStart: () -> Unit,
    onStop: () -> Unit,
    /** Both are called on the thread of the camera. */
    wantsPicture: () -> Boolean,
    onPicture: (Bitmap) -> Unit,
    onPhoto: (Uri) -> Unit,
    onClear: () -> Unit
) {
    DisposableEffect(Unit) { onDispose(onClear) }
    val card = state.english ?: return CameraPanel(
        TcgGame.YUGIOH, state, onStart, onStop, wantsPicture, onPicture, onPhoto,
        cameraHeight = 0.36f,
        hint = "Hold the number at the bottom left, or the code under the picture, in the frame, like 89631139."
    )
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text(card.name, style = MaterialTheme.typography.titleMedium, color = TextPrimary, textAlign = TextAlign.Center)
        AsyncImage(
            model = card.imageUrl,
            contentDescription = "${card.name} in English",
            modifier = Modifier
                .heightIn(max = (LocalConfiguration.current.screenHeightDp * 0.62f).dp)
                .aspectRatio(59f / 86f)
                .clip(RoundedCornerShape(8.dp))
                .background(VaultSurfaceElevated)
        )
        Button(
            onClick = onClear,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 46.dp),
            shape = RoundedCornerShape(8.dp),
            colors = ButtonDefaults.buttonColors(containerColor = VaultAccentWhite, contentColor = VaultBackground)
        ) { Text("Scan another card") }
    }
}

@Composable
private fun RaritySheet(rarities: List<ApiPrinting>, onChoose: (ApiPrinting?) -> Unit) =
    Sheet("Which rarity is it?", onClose = { onChoose(null) }) { RarityChoice(rarities, onChoose) }

@Composable
internal fun RarityChoice(rarities: List<ApiPrinting>, onChoose: (ApiPrinting) -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Text(
        "${rarities.first().card.name} has ${rarities.size} rarities with this code.",
        style = MaterialTheme.typography.bodyMedium,
        color = TextSecondary
    )
    for (printing in rarities) {
        Panel(onClick = { onChoose(printing) }) {
            Row(
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                val rarity = printing.card.rarity
                Box(Modifier.size(10.dp).background(rarityColor(TcgGame.YUGIOH, rarity), CircleShape))
                Text(rarity, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                Icon(Icons.Default.Add, contentDescription = null, tint = TextSecondary)
            }
        }
    }
}

@Composable
private fun AddedCard(entry: CardWithCollection, onAdjust: (String, Int) -> Unit, onOpen: (String) -> Unit) {
    val card = entry.card
    val count = entry.ownedQuantity
    Panel(onClick = { onOpen(card.id) }) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Art(card.imageUrl, card.game)
            Column(Modifier.weight(1f)) {
                Title(card.name)
                Mono(if (card.game == TcgGame.MTG) "${entry.setCode} #${card.collectorNumber}" else card.collectorNumber, TextMuted)
                Mono(card.rarity, TextMuted)
            }
            QuantityStepButton(Icons.Default.Remove, "One ${card.name} less", { onAdjust(card.id, -1) }, enabled = count > 0, sizeDp = 30)
            AnimatedCounterText(
                count = count,
                style = MaterialTheme.typography.titleMedium,
                color = if (count > 0) VaultEmerald else TextMuted
            )
            QuantityStepButton(Icons.Default.Add, "One ${card.name} more", { onAdjust(card.id, 1) }, sizeDp = 30)
        }
    }
}

/** The camera with a frame to hold the code in, or a photo from the device. */
@Composable
private fun CameraPanel(
    game: TcgGame,
    state: ScanState,
    onStart: () -> Unit,
    onStop: () -> Unit,
    wantsPicture: () -> Boolean,
    onPicture: (Bitmap) -> Unit,
    onPhoto: (Uri) -> Unit,
    /** At most, as a share of the screen. */
    cameraHeight: Float = 0.5f,
    hint: String = codeHint(game)
) {
    val context = LocalContext.current
    fun isAllowed() =
        ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    val hasCamera = remember { context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY) }
    var allowed by remember { mutableStateOf(isAllowed()) }
    var asked by rememberSaveable { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }

    val askPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it }
    val pickPhoto = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { photo ->
        photo?.let(onPhoto)
    }
    LaunchedEffect(Unit) {
        if (hasCamera && !allowed && !asked) {
            asked = true
            askPermission.launch(Manifest.permission.CAMERA)
        }
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        // The permission may have been given in the system settings.
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) allowed = isAllowed() }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val controller = remember {
        LifecycleCameraController(context).apply {
            setEnabledUseCases(CameraController.IMAGE_ANALYSIS)
            imageAnalysisTargetSize = CameraController.OutputSize(PixelSize(1440, 1920)) // the code is small print
        }
    }
    val hasFlashlight = remember { context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH) }
    var isLit by remember { mutableStateOf(false) }
    val showCamera = hasCamera && allowed
    if (showCamera) {
        // Only when the screen opens: after coming back from Cardmarket, the card may still be in view.
        LaunchedEffect(Unit) { onStart() }
        DisposableEffect(Unit) { onDispose(onStop) }

        val takePicture by rememberUpdatedState(onPicture)
        DisposableEffect(controller) {
            val thread = Executors.newSingleThreadExecutor()
            controller.setImageAnalysisAnalyzer(thread) { image ->
                image.use {
                    if (wantsPicture()) {
                        takePicture(pictureInFrame(it.toBitmap(), it.cropRect, it.imageInfo.rotationDegrees))
                    }
                }
            }
            onDispose {
                controller.clearImageAnalysisAnalyzer()
                thread.shutdown()
            }
        }
        DisposableEffect(lifecycleOwner) {
            controller.initializationFuture.addListener({
                val back = CameraSelector.DEFAULT_BACK_CAMERA
                val front = CameraSelector.DEFAULT_FRONT_CAMERA
                runCatching { controller.cameraSelector = if (controller.hasCamera(back)) back else front }
                    .onFailure { problem = "The camera could not be started." }
            }, ContextCompat.getMainExecutor(context))
            controller.bindToLifecycle(lifecycleOwner)
            // Also goes off when the app is left.
            val torch = Observer<Int> { isLit = it == TorchState.ON }
            controller.torchState.observe(lifecycleOwner, torch)
            onDispose {
                controller.torchState.removeObserver(torch)
                controller.unbind()
                isLit = false
            }
        }
    }

    Surface(
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            if (showCamera) {
                val height = (LocalConfiguration.current.screenHeightDp * cameraHeight).dp
                Box(
                    modifier = Modifier
                        .heightIn(max = height)
                        .aspectRatio(1f)
                        .background(Color.Black),
                    contentAlignment = Alignment.Center
                ) {
                    AndroidView(
                        factory = {
                            PreviewView(it).apply {
                                // Unlike a SurfaceView, stays inside its box while scrolling.
                                implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                                scaleType = PreviewView.ScaleType.FILL_CENTER
                                this.controller = controller
                            }
                        },
                        modifier = Modifier.matchParentSize()
                    )
                    CodeFrame(if (state.isLooking) gameAccentColor(game) else Color.White.copy(alpha = 0.7f))
                }
            } else {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = if (hasCamera) "Allow the camera to scan cards, or choose a photo."
                        else "No camera found. Choose a photo of your card.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = TextSecondary,
                        textAlign = TextAlign.Center
                    )
                    if (hasCamera) {
                        // After two refusals Android no longer asks, so this always works.
                        TextButton(onClick = {
                            context.startActivity(
                                Intent(
                                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                    Uri.fromParts("package", context.packageName, null)
                                )
                            )
                        }) { Text("Open settings", color = TextPrimary) }
                    }
                }
            }
            Text(
                text = hint,
                style = MaterialTheme.typography.bodyMedium,
                color = TextPrimary,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp)
            )
            Text(
                text = problem ?: when {
                    state.message != null -> state.message
                    state.isLooking -> "Looking for the code…"
                    showCamera -> "Tap the button to scan a card."
                    else -> ""
                },
                style = MaterialTheme.typography.bodyMedium,
                color = TextSecondary,
                textAlign = TextAlign.Center,
                minLines = 2,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp)
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(12.dp),
                contentAlignment = Alignment.Center
            ) {
                TextButton(
                    onClick = {
                        pickPhoto.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
                    modifier = Modifier.align(Alignment.CenterStart)
                ) {
                    Icon(Icons.Default.PhotoLibrary, contentDescription = null, tint = TextSecondary)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Photo", color = TextSecondary)
                }
                if (showCamera) {
                    ScanButton(gameAccentColor(game), state.isLooking, onClick = if (state.isLooking) onStop else onStart)
                    if (hasFlashlight) {
                        IconToggleButton(
                            checked = isLit,
                            onCheckedChange = { controller.enableTorch(it) },
                            modifier = Modifier.align(Alignment.CenterEnd),
                            colors = IconButtonDefaults.iconToggleButtonColors(
                                contentColor = TextSecondary,
                                checkedContainerColor = VaultAccentWhite,
                                checkedContentColor = VaultBackground
                            )
                        ) {
                            Icon(
                                if (isLit) Icons.Default.FlashlightOn else Icons.Default.FlashlightOff,
                                contentDescription = "Flashlight"
                            )
                        }
                    }
                }
            }
        }
    }
}

/** Darkens what is not read. */
@Composable
private fun CodeFrame(color: Color) {
    Canvas(modifier = Modifier.fillMaxSize()) {
        val frame = Size(size.width * FRAME_WIDTH, size.height * FRAME_HEIGHT)
        val corner = Offset((size.width - frame.width) / 2, (size.height - frame.height) / 2)
        clipRect(corner.x, corner.y, corner.x + frame.width, corner.y + frame.height, ClipOp.Difference) {
            drawRect(Color.Black.copy(alpha = 0.55f))
        }
        drawRoundRect(color, corner, frame, CornerRadius(8.dp.toPx()), Stroke(2.dp.toPx()))
    }
}

@Composable
private fun ScanButton(accent: Color, isLooking: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(64.dp)
            .clip(CircleShape)
            .border(4.dp, accent, CircleShape)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = if (isLooking) "Stop scanning" else "Scan card" },
        contentAlignment = Alignment.Center
    ) {
        Box(
            modifier = Modifier
                .size(if (isLooking) 24.dp else 48.dp)
                .background(VaultAccentWhite, if (isLooking) RoundedCornerShape(4.dp) else CircleShape)
        )
    }
}

/** The frame, as a share of the camera picture. What is outside it is not read. */
private const val FRAME_WIDTH = 0.88f
private const val FRAME_HEIGHT = 0.34f

/** The part of a camera picture that is inside the frame. The screen shows only [visible], turned by [degrees]. */
internal fun pictureInFrame(picture: Bitmap, visible: Rect, degrees: Int): Bitmap {
    val isTurned = degrees % 180 != 0
    val width = (visible.width() * if (isTurned) FRAME_HEIGHT else FRAME_WIDTH).toInt()
    val height = (visible.height() * if (isTurned) FRAME_WIDTH else FRAME_HEIGHT).toInt()
    val turn = Matrix().apply { postRotate(degrees.toFloat()) }
    return Bitmap.createBitmap(
        picture, visible.centerX() - width / 2, visible.centerY() - height / 2, width, height, turn, true
    )
}
