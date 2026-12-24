package com.tcgvault.app.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.TorchState
import androidx.camera.view.CameraController
import androidx.camera.view.LifecycleCameraController
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FlashlightOff
import androidx.compose.material.icons.filled.FlashlightOn
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.IconToggleButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.Observer
import coil.compose.AsyncImage
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.model.cardCount
import com.tcgvault.app.data.remote.ScanStatus
import com.tcgvault.app.data.repository.CardPrintingOption
import com.tcgvault.app.ui.components.CardmarketLink
import com.tcgvault.app.ui.components.QuantityStepButton
import com.tcgvault.app.ui.components.gameAccentColor
import com.tcgvault.app.ui.components.rarityColor
import com.tcgvault.app.ui.theme.MonoFont
import com.tcgvault.app.ui.theme.SubtleBorder
import com.tcgvault.app.ui.theme.TextMuted
import com.tcgvault.app.ui.theme.TextPrimary
import com.tcgvault.app.ui.theme.TextSecondary
import com.tcgvault.app.ui.theme.VaultAccentWhite
import com.tcgvault.app.ui.theme.VaultBackground
import com.tcgvault.app.ui.theme.VaultGold
import com.tcgvault.app.ui.theme.VaultSurface
import com.tcgvault.app.ui.theme.VaultSurfaceElevated
import com.tcgvault.app.ui.viewmodel.FixScanState
import com.tcgvault.app.ui.viewmodel.Scan
import com.tcgvault.app.ui.viewmodel.ScanResult
import java.io.File

/** Photographs cards, works out which ones they are, and puts them in the collection once the user agrees. */
@Composable
fun ScanScreen(
    game: TcgGame,
    scans: List<Scan>,
    newPhotoFile: () -> File,
    onPhoto: (Uri) -> Unit,
    onRetry: (Scan) -> Unit,
    onDiscard: (Scan) -> Unit,
    onDiscardAll: () -> Unit,
    onChangeQuantity: (Scan, Int) -> Unit,
    onFix: (Scan) -> Unit,
    onAddAll: () -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    val copies = scans.filter { it.readyPrinting != null }.sumOf { it.quantity }
    Box(modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(
                top = 10.dp,
                bottom = bottomContentPadding + if (copies > 0) 60.dp else 0.dp
            )
        ) {
            item(key = "camera") { CameraPanel(game, newPhotoFile, onPhoto) }
            if (scans.isEmpty()) {
                item(key = "empty") { NoScans(game) }
            } else {
                item(key = "clear") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            "Not in your collection yet",
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextSecondary
                        )
                        TextButton(onClick = onDiscardAll) { Text("Clear all", color = TextSecondary) }
                    }
                }
            }
            items(scans, key = { it.id }) { scan ->
                ScanRow(
                    scan = scan,
                    onRetry = { onRetry(scan) },
                    onDiscard = { onDiscard(scan) },
                    onChangeQuantity = { onChangeQuantity(scan, it) },
                    onFix = { onFix(scan) }
                )
            }
        }
        if (copies > 0) {
            Button(
                onClick = onAddAll,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = bottomContentPadding)
                    .height(48.dp),
                shape = CircleShape,
                elevation = ButtonDefaults.buttonElevation(defaultElevation = 8.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = VaultAccentWhite,
                    contentColor = VaultBackground
                )
            ) {
                Text("Add ${cardCount(copies)} to collection", fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun NoScans(game: TcgGame) {
    Surface(
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text("No scanned cards yet", style = MaterialTheme.typography.titleMedium, color = TextPrimary)
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = "Fill the frame with one ${game.displayName} card and take a photo. " +
                    "Its name, set and number are read from it.",
                style = MaterialTheme.typography.bodyMedium,
                color = TextMuted,
                textAlign = TextAlign.Center
            )
        }
    }
}

/** The camera with a frame to hold a card in, or photos from the device. */
@Composable
private fun CameraPanel(game: TcgGame, newPhotoFile: () -> File, onPhoto: (Uri) -> Unit) {
    val context = LocalContext.current
    fun isAllowed() =
        ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    val hasCamera = remember { context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY) }
    var allowed by remember { mutableStateOf(isAllowed()) }
    var asked by rememberSaveable { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    var isTaking by remember { mutableStateOf(false) }

    val askPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it }
    val pickPhotos = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia()) { photos ->
        photos.forEach(onPhoto)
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
            setEnabledUseCases(CameraController.IMAGE_CAPTURE)
            imageCaptureMode = ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY // small print has to be readable
        }
    }
    val hasFlashlight = remember { context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH) }
    var isLit by remember { mutableStateOf(false) }
    val showCamera = hasCamera && allowed
    if (showCamera) {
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

    fun takePhoto() {
        isTaking = true
        problem = null
        val file = newPhotoFile()
        // The photo is cropped to what the preview shows.
        val saved = object : ImageCapture.OnImageSavedCallback {
            override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                isTaking = false
                onPhoto(file.toUri())
            }

            override fun onError(exception: ImageCaptureException) {
                isTaking = false
                problem = "The photo could not be taken. Please try again."
            }
        }
        runCatching {
            controller.takePicture(
                ImageCapture.OutputFileOptions.Builder(file).build(), ContextCompat.getMainExecutor(context), saved
            )
        }.onFailure { // the camera is still starting
            isTaking = false
            problem = "The camera is not ready yet."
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
                val height = (LocalConfiguration.current.screenHeightDp * 0.5f).dp
                Box(
                    modifier = Modifier
                        .heightIn(max = height)
                        .aspectRatio(0.78f)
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
                    Box(
                        modifier = Modifier
                            .fillMaxSize(0.9f)
                            .aspectRatio(0.716f)
                            .border(2.dp, Color.White.copy(alpha = 0.8f), RoundedCornerShape(12.dp))
                    )
                }
            } else {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = if (hasCamera) "Allow the camera to scan cards, or choose photos of them."
                        else "No camera found. Choose photos of your cards.",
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
            problem?.let {
                Text(
                    text = it,
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextSecondary,
                    modifier = Modifier.padding(top = 10.dp)
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(12.dp),
                contentAlignment = Alignment.Center
            ) {
                TextButton(
                    onClick = {
                        pickPhotos.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
                    modifier = Modifier.align(Alignment.CenterStart)
                ) {
                    Icon(Icons.Default.PhotoLibrary, contentDescription = null, tint = TextSecondary)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Photos", color = TextSecondary)
                }
                if (showCamera) {
                    ShutterButton(accent = gameAccentColor(game), enabled = !isTaking, onClick = ::takePhoto)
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

@Composable
private fun ShutterButton(accent: Color, enabled: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(64.dp)
            .clip(CircleShape)
            .border(4.dp, accent, CircleShape)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = "Scan card" }
            .padding(8.dp)
            .background(VaultAccentWhite.copy(alpha = if (enabled) 1f else 0.4f), CircleShape)
    )
}

@Composable
private fun ScanRow(
    scan: Scan,
    onRetry: () -> Unit,
    onDiscard: () -> Unit,
    onChangeQuantity: (Int) -> Unit,
    onFix: () -> Unit
) {
    val found = scan.found
    val ready = scan.readyPrinting
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(enabled = found != null, onClick = onFix),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, if (found != null && ready == null) VaultGold.copy(alpha = 0.6f) else SubtleBorder)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            AsyncImage(
                model = ready?.card?.imageUrl ?: scan.photo,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .width(42.dp)
                    .height(58.dp)
                    .clip(RoundedCornerShape(5.dp))
                    .background(VaultSurfaceElevated)
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = when (scan.result) {
                        ScanResult.Reading -> "Reading card…"
                        is ScanResult.Failed -> "Scan failed"
                        is ScanResult.Found -> scan.result.card.name.ifEmpty { "Unknown card" }
                    },
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Medium,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(modifier = Modifier.height(2.dp))
                if (ready != null) {
                    Text(
                        text = "${ready.setCode} · #${ready.card.collectorNumber}",
                        fontFamily = MonoFont,
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = ready.card.rarity,
                        style = MaterialTheme.typography.labelMedium,
                        color = rarityColor(ready.card.game, ready.card.rarity),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    CardmarketLink(ready.card.id)
                } else {
                    Text(
                        text = when (scan.result) {
                            ScanResult.Reading -> "Name, set and number"
                            is ScanResult.Failed -> scan.result.message
                            is ScanResult.Found -> scan.result.card.note ?: "Pick the version you have."
                        },
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted
                    )
                }
            }
            if (ready != null) {
                QuantityStepButton(
                    icon = Icons.Default.Remove,
                    contentDescription = "One less",
                    onClick = { onChangeQuantity(-1) }
                )
                Text(
                    text = scan.quantity.toString(),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = TextPrimary
                )
                QuantityStepButton(
                    icon = Icons.Default.Add,
                    contentDescription = "One more",
                    onClick = { onChangeQuantity(1) },
                    isPrimary = true
                )
            } else {
                when (scan.result) {
                    ScanResult.Reading ->
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = TextSecondary)
                    is ScanResult.Failed -> TextButton(onClick = onRetry) { Text("Try again", color = TextPrimary) }
                    is ScanResult.Found -> TextButton(onClick = onFix) {
                        Text(if (found?.status == ScanStatus.VERSION) "Pick" else "Check", color = VaultGold)
                    }
                }
                IconButton(onClick = onDiscard, modifier = Modifier.size(32.dp)) {
                    Icon(
                        Icons.Default.Close,
                        contentDescription = "Discard",
                        tint = TextSecondary,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }
    }
}

/** Corrects what a photo was taken for: another card, or another printing of it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FixScanSheet(
    state: FixScanState,
    onQueryChange: (String) -> Unit,
    onSelectName: (String) -> Unit,
    onSearch: () -> Unit,
    onPick: (CardPrintingOption) -> Unit,
    onDismiss: () -> Unit
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = VaultSurface,
        contentColor = TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp)
        ) {
            val name = state.name
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                AsyncImage(
                    model = state.scan.photo,
                    contentDescription = "Your photo",
                    modifier = Modifier
                        .heightIn(max = 130.dp)
                        .width(95.dp)
                        .clip(RoundedCornerShape(6.dp))
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = name ?: "Which card is this?",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = TextPrimary
                    )
                    if (name != null) {
                        state.scan.found?.takeIf { it.name == name }?.note?.let {
                            Text(it, style = MaterialTheme.typography.bodyMedium, color = TextSecondary)
                        }
                        TextButton(onClick = onSearch, contentPadding = PaddingValues(0.dp)) {
                            Text("Not this card", color = VaultGold)
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(12.dp))
            if (name == null) {
                CardNameSearchResults(
                    state.query, state.names, state.isSearching, state.offline, onQueryChange, onSelectName
                )
            } else {
                PickPrinting(state, onPick)
            }
        }
    }
}

@Composable
private fun PickPrinting(state: FixScanState, onPick: (CardPrintingOption) -> Unit) {
    val suggested = state.suggested
    var picked by remember(state.name) { mutableStateOf(suggested) }
    // The suggestion comes first, and is there before the others are.
    val all = (listOfNotNull(suggested) + state.printings)
        .groupBy { it.card.id }
        .map { (_, same) -> same.maxBy { it.ownedQuantity } }
    val chosen = picked ?: all.singleOrNull()
    LazyColumn(
        modifier = Modifier.heightIn(max = 340.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        items(all, key = { it.card.id }) { printing ->
            PrintingRow(printing, selected = chosen?.card?.id == printing.card.id, onClick = { picked = printing })
        }
        if (state.isLoadingPrintings) {
            item(key = "loading") { SheetLoading("Finding printings...") }
        } else if (all.isEmpty()) {
            item(key = "none") { SheetNote("No printings found.") }
        }
    }
    Spacer(modifier = Modifier.height(12.dp))
    Button(
        onClick = { chosen?.let(onPick) },
        enabled = chosen != null,
        modifier = Modifier
            .fillMaxWidth()
            .height(46.dp),
        shape = RoundedCornerShape(8.dp),
        colors = ButtonDefaults.buttonColors(containerColor = VaultAccentWhite, contentColor = VaultBackground)
    ) {
        Text("Use this version", fontWeight = FontWeight.SemiBold)
    }
}
