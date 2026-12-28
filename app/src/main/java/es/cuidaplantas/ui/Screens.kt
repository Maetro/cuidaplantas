package es.cuidaplantas.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavType
import androidx.navigation.compose.*
import androidx.navigation.navArgument
import es.cuidaplantas.*
import es.cuidaplantas.data.*
import java.time.LocalDate

@Composable
fun AppNav(vm: AppViewModel) {
    val nav = rememberNavController()
    NavHost(nav, startDestination = "plantas", modifier = Modifier.background(Background)) {
        composable("plantas") { HomeScreen(vm, nav) }
        composable("avisos") { AvisosScreen(vm, nav) }
        composable("ajustes") { SettingsScreen(vm) { nav.popBackStack() } }
        composable("planta/{id}", listOf(navArgument("id") { type = NavType.LongType })) {
            PlantScreen(vm, nav, it.arguments!!.getLong("id"))
        }
        composable("consulta?plantId={plantId}", listOf(navArgument("plantId") { type = NavType.LongType; defaultValue = -1L })) {
            val id = it.arguments!!.getLong("plantId").takeIf { v -> v >= 0 }
            ConsultScreen(vm, nav, id)
        }
    }
}

@Composable
private fun BottomBar(nav: androidx.navigation.NavController, current: String) {
    NavigationBar(containerColor = Color(0xFFF9F9FB)) {
        NavigationBarItem(
            selected = current == "plantas", onClick = { if (current != "plantas") nav.navigate("plantas") { popUpTo("plantas") } },
            icon = { Icon(Icons.Filled.Eco, null) }, label = { Text("Plantas") },
            colors = NavigationBarItemDefaults.colors(indicatorColor = GreenSoft, selectedIconColor = Green, selectedTextColor = Green),
        )
        NavigationBarItem(
            selected = current == "avisos", onClick = { if (current != "avisos") nav.navigate("avisos") { popUpTo("plantas") } },
            icon = { Icon(Icons.Filled.Notifications, null) }, label = { Text("Avisos") },
            colors = NavigationBarItemDefaults.colors(indicatorColor = GreenSoft, selectedIconColor = Green, selectedTextColor = Green),
        )
    }
}

// ------------------------------------------------------------------ Inicio

@Composable
fun HomeScreen(vm: AppViewModel, nav: androidx.navigation.NavController) {
    val plants by vm.plants.collectAsStateWithLifecycle()
    var adding by remember { mutableStateOf(false) }
    Scaffold(containerColor = Background, bottomBar = { BottomBar(nav, "plantas") }) { pad ->
        Box(Modifier.padding(pad).fillMaxSize()) {
            Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
                Row(Modifier.fillMaxWidth().statusBarsPadding().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Mis plantas", style = MaterialTheme.typography.headlineLarge, modifier = Modifier.weight(1f))
                    IconButton(onClick = { adding = true }) { Icon(Icons.Filled.Add, "Añadir planta", tint = Green) }
                    IconButton(onClick = { nav.navigate("ajustes") }) { Icon(Icons.Filled.Settings, "Ajustes", tint = Secondary) }
                }
                val due = plants.filter { it.due }
                if (due.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    Card {
                        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Icon(Icons.Filled.WaterDrop, null, tint = Orange, modifier = Modifier.size(28.dp))
                            Column {
                                Text(
                                    if (due.size == 1) "1 planta necesita agua" else "${due.size} plantas necesitan agua",
                                    style = MaterialTheme.typography.titleMedium,
                                )
                                Text(due.joinToString(", ") { it.plant.name }, color = Secondary, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
                Spacer(Modifier.height(16.dp))
                if (plants.isEmpty()) {
                    Card {
                        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Todavía no hay plantas", style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Pulsa el botón verde, haz una foto a una planta y la añadiremos juntas.",
                                color = Secondary, style = MaterialTheme.typography.bodyLarge,
                            )
                        }
                    }
                } else {
                    LazyVerticalGrid(
                        GridCells.Fixed(2),
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                        contentPadding = PaddingValues(bottom = 100.dp),
                    ) {
                        items(plants, key = { it.plant.id }) { p -> PlantCard(p) { nav.navigate("planta/${p.plant.id}") } }
                    }
                }
            }
            ExtendedFloatingActionButton(
                onClick = { vm.resetConsult(); nav.navigate("consulta") },
                containerColor = Green, contentColor = Color.White,
                modifier = Modifier.align(Alignment.BottomCenter).padding(20.dp).fillMaxWidth().height(56.dp),
                shape = RoundedCornerShape(28.dp),
            ) {
                Icon(Icons.Filled.PhotoCamera, null)
                Spacer(Modifier.width(10.dp))
                Text("Hacer foto o preguntar", style = MaterialTheme.typography.labelLarge)
            }
        }
    }
    if (adding) PlantDialog(null, onDismiss = { adding = false }) { name, days ->
        vm.addPlant(name, days); adding = false
    }
}

@Composable
private fun PlantCard(p: PlantUi, onClick: () -> Unit) {
    Card(Modifier.clickable(onClick = onClick)) {
        PlantImage(p.lastPhoto, Modifier.fillMaxWidth().height(150.dp))
        Column(Modifier.padding(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(p.plant.name, style = MaterialTheme.typography.titleMedium, maxLines = 2)
            Chip("Riego: ${p.label}", p.due)
        }
    }
}

// ------------------------------------------------------------------ Avisos

@Composable
fun AvisosScreen(vm: AppViewModel, nav: androidx.navigation.NavController) {
    val plants by vm.plants.collectAsStateWithLifecycle()
    val today = LocalDate.now()
    val season = Season.of(today)
    val sorted = plants.sortedBy { it.daysUntil }
    Scaffold(containerColor = Background, bottomBar = { BottomBar(nav, "avisos") }) { pad ->
        LazyColumn(Modifier.padding(pad).fillMaxSize().padding(horizontal = 20.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
            item {
                Text("Avisos", style = MaterialTheme.typography.headlineLarge, modifier = Modifier.statusBarsPadding().padding(top = 12.dp))
                Spacer(Modifier.height(12.dp))
                Card {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Icon(Icons.Filled.WbSunny, null, tint = Color(0xFF2A6FB5), modifier = Modifier.size(28.dp))
                        Column {
                            Text("Estamos en ${season.label}", style = MaterialTheme.typography.titleMedium)
                            Text(season.hint, color = Secondary, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
            if (sorted.isEmpty()) item { Text("Aún no hay plantas.", color = Secondary, modifier = Modifier.padding(top = 24.dp)) }
            val groups = listOf(
                "Hoy o antes" to sorted.filter { it.daysUntil <= 0 },
                "Esta semana" to sorted.filter { it.daysUntil in 1..7 },
                "Más adelante" to sorted.filter { it.daysUntil > 7 },
            )
            for ((title, list) in groups) {
                if (list.isEmpty()) continue
                item { SectionLabel(title) }
                item {
                    Card {
                        list.forEachIndexed { i, p ->
                            if (i > 0) HorizontalDivider(Modifier.padding(start = 76.dp), color = MaterialTheme.colorScheme.surfaceVariant)
                            Row(
                                Modifier.clickable { nav.navigate("planta/${p.plant.id}") }.padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                PlantImage(p.lastPhoto, Modifier.size(48.dp).clip(RoundedCornerShape(12.dp)))
                                Column(Modifier.weight(1f)) {
                                    Text(p.plant.name, style = MaterialTheme.typography.titleMedium)
                                    Text("Último riego: ${p.lastWatered.dayOfMonth}/${p.lastWatered.monthValue}", color = Secondary, style = MaterialTheme.typography.bodyMedium)
                                }
                                Chip(p.label, p.due)
                            }
                        }
                    }
                }
            }
        }
    }
}

// ------------------------------------------------------------------ Planta

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlantScreen(vm: AppViewModel, nav: androidx.navigation.NavController, id: Long) {
    val p by vm.plant(id).collectAsStateWithLifecycle(null)
    val entries by vm.entries(id).collectAsStateWithLifecycle(emptyList())
    var editing by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    val plant = p ?: return
    Box(Modifier.fillMaxSize().background(Background)) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Box {
                PlantImage(plant.lastPhoto, Modifier.fillMaxWidth().height(260.dp))
                Row(Modifier.fillMaxWidth().statusBarsPadding().padding(8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    RoundIcon(Icons.AutoMirrored.Filled.ArrowBack, "Volver") { nav.popBackStack() }
                    Row {
                        RoundIcon(Icons.Filled.Edit, "Editar") { editing = true }
                        Spacer(Modifier.width(8.dp))
                        RoundIcon(Icons.Filled.Delete, "Borrar planta") { deleting = true }
                    }
                }
            }
            Column(
                Modifier.offset(y = (-24).dp).clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)).background(Background).padding(20.dp).padding(bottom = 80.dp),
            ) {
                Text(plant.plant.name, style = MaterialTheme.typography.headlineMedium)
                if (plant.plant.species.isNotBlank()) Text(plant.plant.species, color = Secondary, style = MaterialTheme.typography.bodyMedium)
                Spacer(Modifier.height(14.dp))
                Card {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Próximo riego", color = Secondary, style = MaterialTheme.typography.bodyMedium)
                            Text(plant.label, style = MaterialTheme.typography.titleMedium, color = if (plant.due) Orange else Ink)
                            val season = Season.of(LocalDate.now())
                            Text(
                                "En ${season.label}: cada ${WateringSchedule.effectiveInterval(plant.plant.intervalDays, LocalDate.now())} días",
                                color = Secondary, style = MaterialTheme.typography.bodyMedium,
                            )
                        }
                        Button(onClick = { vm.water(id) }, shape = RoundedCornerShape(22.dp), modifier = Modifier.height(48.dp)) { Text("Ya la he regado") }
                    }
                }
                SectionLabel("Historial")
                if (entries.isEmpty()) {
                    Text("Aún no hay nada. Haz una foto o una pregunta para empezar.", color = Secondary)
                } else {
                    Card {
                        entries.forEachIndexed { i, e ->
                            if (i > 0) HorizontalDivider(Modifier.padding(start = 16.dp), color = MaterialTheme.colorScheme.surfaceVariant)
                            EntryRow(e)
                        }
                    }
                }
            }
        }
        ExtendedFloatingActionButton(
            onClick = { vm.resetConsult(); nav.navigate("consulta?plantId=$id") },
            containerColor = Green, contentColor = Color.White, shape = RoundedCornerShape(28.dp),
            modifier = Modifier.align(Alignment.BottomEnd).navigationBarsPadding().padding(20.dp).height(56.dp),
        ) {
            Icon(Icons.Filled.PhotoCamera, null)
            Spacer(Modifier.width(10.dp))
            Text("Foto o pregunta", style = MaterialTheme.typography.labelLarge)
        }
    }
    if (editing) PlantDialog(plant.plant, onDismiss = { editing = false }) { name, days ->
        vm.updatePlant(plant.plant.copy(name = name, intervalDays = days)); editing = false
    }
    if (deleting) AlertDialog(
        onDismissRequest = { deleting = false },
        title = { Text("¿Borrar ${plant.plant.name}?") },
        text = { Text("Se borrará también todo su historial.") },
        confirmButton = { TextButton(onClick = { vm.deletePlant(plant.plant); deleting = false; nav.popBackStack() }) { Text("Borrar", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = { deleting = false }) { Text("Cancelar") } },
    )
}

@Composable
private fun RoundIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, desc: String, onClick: () -> Unit) {
    Surface(onClick = onClick, shape = androidx.compose.foundation.shape.CircleShape, color = Color.White.copy(alpha = 0.9f), modifier = Modifier.size(44.dp)) {
        Box(contentAlignment = Alignment.Center) { Icon(icon, desc, tint = Ink) }
    }
}

private val months = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

@Composable
private fun EntryRow(e: Entry) {
    val d = ReminderWorker.toDate(e.date)
    val title = when (e.type) {
        EntryType.RIEGO -> "Regada"
        EntryType.FOTO -> "Foto"
        EntryType.PREGUNTA -> "Pregunta"
        EntryType.NOTA -> "Nota"
    }
    Row(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        if (e.photoPath != null) PlantImage(e.photoPath, Modifier.size(64.dp).clip(RoundedCornerShape(12.dp)))
        else Box(Modifier.size(64.dp).clip(RoundedCornerShape(12.dp)).background(GreenSoft), contentAlignment = Alignment.Center) {
            Icon(if (e.type == EntryType.RIEGO) Icons.Filled.WaterDrop else Icons.Filled.ChatBubbleOutline, null, tint = Green)
        }
        Column(Modifier.weight(1f)) {
            Text("${d.dayOfMonth} ${months[d.monthValue - 1]} ${d.year} · $title", color = Secondary, style = MaterialTheme.typography.labelMedium)
            if (!e.question.isNullOrBlank()) Text(e.question, style = MaterialTheme.typography.titleMedium)
            if (!e.answer.isNullOrBlank()) Text(e.answer, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
private fun PlantDialog(plant: Plant?, onDismiss: () -> Unit, onSave: (String, Int) -> Unit) {
    var name by remember { mutableStateOf(plant?.name ?: "") }
    var days by remember { mutableStateOf((plant?.intervalDays ?: 7).toString()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (plant == null) "Nueva planta" else "Editar planta") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(name, { name = it }, label = { Text("Nombre") }, singleLine = true)
                OutlinedTextField(
                    days, { days = it.filter(Char::isDigit).take(2) }, label = { Text("Regar cada (días, en primavera)") },
                    singleLine = true, keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = KeyboardType.Number),
                )
                Text("En verano se riega antes y en invierno más tarde, automáticamente.", color = Secondary, style = MaterialTheme.typography.bodyMedium)
            }
        },
        confirmButton = {
            TextButton(enabled = name.isNotBlank(), onClick = { onSave(name.trim(), (days.toIntOrNull() ?: 7).coerceIn(1, 60)) }) { Text("Guardar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
    )
}

// ------------------------------------------------------------------ Consulta

@Composable
fun ConsultScreen(vm: AppViewModel, nav: androidx.navigation.NavController, plantId: Long?) {
    val context = LocalContext.current
    val state by vm.consult.collectAsStateWithLifecycle()
    val photo by vm.photo.collectAsStateWithLifecycle()
    val question by vm.question.collectAsStateWithLifecycle()
    val plants by vm.plants.collectAsStateWithLifecycle()
    var pending by rememberSaveable { mutableStateOf<Uri?>(null) }

    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok -> if (ok) pending?.let { vm.setPhoto(it) } }
    val gallery = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> uri?.let { vm.setPhoto(it) } }

    Column(Modifier.fillMaxSize().background(Background).statusBarsPadding().navigationBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { nav.popBackStack() }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Volver") }
            Text("Nueva consulta", style = MaterialTheme.typography.headlineMedium)
        }
        Spacer(Modifier.height(12.dp))
        val done = state as? ConsultState.Done
        Card {
            if (photo != null) PlantImage(photo, Modifier.fillMaxWidth().height(260.dp))
            else Box(Modifier.fillMaxWidth().height(160.dp), contentAlignment = Alignment.Center) {
                Text("Aún no hay foto", color = Secondary)
            }
        }
        if (done == null) {
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                BigButton("Hacer foto", {
                    val uri = es.cuidaplantas.data.Photos.cameraUri(context); pending = uri; camera.launch(uri)
                }, Modifier.weight(1f))
                BigButton("Galería", { gallery.launch(androidx.activity.result.PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, Modifier.weight(1f), primary = false)
            }
            Spacer(Modifier.height(16.dp))
            OutlinedTextField(
                question, { vm.question.value = it }, modifier = Modifier.fillMaxWidth(),
                label = { Text("¿Qué quieres preguntar? (opcional)") }, minLines = 2,
                colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White),
                shape = RoundedCornerShape(14.dp),
            )
            Spacer(Modifier.height(16.dp))
            when (val s = state) {
                is ConsultState.Loading -> Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(28.dp), color = Green); Spacer(Modifier.width(12.dp)); Text("Mirando tu planta…")
                }
                else -> {
                    if (s is ConsultState.Failed) Text(s.message, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(bottom = 12.dp))
                    BigButton("Preguntar", { vm.ask(plantId) }, enabled = photo != null || question.isNotBlank())
                }
            }
        } else {
            ConsultResult(vm, nav, done, plantId, plants)
        }
    }
}

@Composable
private fun ConsultResult(vm: AppViewModel, nav: androidx.navigation.NavController, done: ConsultState.Done, plantId: Long?, plants: List<PlantUi>) {
    val a = done.analysis
    val finish = { nav.popBackStack(); Unit }
    val matched = plants.firstOrNull { it.plant.id == a.plantId }
    var step by remember { mutableStateOf(if (plantId != null) "forzada" else if (matched != null && a.isPlant) "reconocida" else "nueva") }
    var picking by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf(a.suggestedName) }
    var days by remember { mutableStateOf((a.intervalDays ?: 7).toString()) }

    Spacer(Modifier.height(16.dp))
    if (a.answer.isNotBlank()) {
        Card { Text(a.answer, modifier = Modifier.padding(16.dp), style = MaterialTheme.typography.bodyLarge) }
        Spacer(Modifier.height(16.dp))
    }
    when {
        plantId != null -> {
            BigButton("Guardar en el historial", { vm.saveToPlant(plantId, a, finish) })
        }
        !a.isPlant -> {
            Text("No parece una planta, así que no la guardo.", color = Secondary)
            Spacer(Modifier.height(12.dp)); BigButton("Cerrar", { finish() }, primary = false)
        }
        step == "reconocida" && matched != null -> {
            Text("Parece tu ${matched.plant.name}", style = MaterialTheme.typography.headlineMedium)
            Text("Coincide con las fotos que tengo guardadas.", color = Secondary)
            Spacer(Modifier.height(12.dp))
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                BigButton("Sí, es esa", { vm.saveToPlant(matched.plant.id, a, finish) })
                if (plants.size > 1) BigButton("No, es otra de mis plantas", { picking = true }, primary = false)
                BigButton("Es una planta nueva", { step = "nueva" }, primary = false)
            }
        }
        else -> {
            Text(if (plants.isEmpty()) "Vamos a añadirla" else "No la tengo registrada", style = MaterialTheme.typography.headlineMedium)
            if (plants.isNotEmpty()) Text("¿Es una planta nueva?", color = Secondary)
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                name, { name = it }, label = { Text("Nombre de la planta") }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White),
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                days, { days = it.filter(Char::isDigit).take(2) }, label = { Text("Regar cada (días, en primavera)") }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = KeyboardType.Number),
                colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White),
            )
            Spacer(Modifier.height(12.dp))
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                BigButton("Sí, añadir planta nueva", {
                    vm.saveAsNewPlant(name.ifBlank { "Planta nueva" }, (days.toIntOrNull() ?: 7).coerceIn(1, 60), a, finish)
                })
                if (plants.isNotEmpty()) BigButton("No, es una de mis plantas", { picking = true }, primary = false)
            }
        }
    }
    if (picking) AlertDialog(
        onDismissRequest = { picking = false },
        title = { Text("¿Cuál es?") },
        text = {
            Column {
                plants.forEach { p ->
                    TextButton(onClick = { picking = false; vm.saveToPlant(p.plant.id, a, finish) }, modifier = Modifier.fillMaxWidth()) {
                        Text(p.plant.name, modifier = Modifier.fillMaxWidth())
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancelar") } },
    )
}

// ------------------------------------------------------------------ Ajustes

@Composable
fun SettingsScreen(vm: AppViewModel, onBack: () -> Unit) {
    var key by remember { mutableStateOf(vm.settings.apiKey) }
    var reminders by remember { mutableStateOf(vm.settings.remindersOn) }
    var show by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf<String?>(null) }
    var confirmImport by remember { mutableStateOf<Uri?>(null) }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { uri -> uri?.let { vm.exportBackup(it) { m -> status = m } } }
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> confirmImport = uri }
    Column(Modifier.fillMaxSize().background(Background).statusBarsPadding().navigationBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Volver") }
            Text("Ajustes", style = MaterialTheme.typography.headlineMedium)
        }
        SectionLabel("Clave de Claude")
        OutlinedTextField(
            key, { key = it; vm.settings.apiKey = it }, modifier = Modifier.fillMaxWidth(), singleLine = true,
            visualTransformation = if (show) androidx.compose.ui.text.input.VisualTransformation.None else PasswordVisualTransformation(),
            label = { Text("Clave de la API (sk-ant-…)") },
            trailingIcon = { TextButton(onClick = { show = !show }) { Text(if (show) "Ocultar" else "Ver") } },
            colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White),
        )
        Text("Se guarda solo en este móvil. Se necesita para que la IA mire las fotos y responda.", color = Secondary, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 8.dp, start = 4.dp))
        SectionLabel("Avisos")
        Card {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Avisarme del riego", style = MaterialTheme.typography.titleMedium)
                    Text("Una notificación cada mañana a las 9:00 si toca regar.", color = Secondary, style = MaterialTheme.typography.bodyMedium)
                }
                Switch(reminders, { reminders = it; vm.settings.remindersOn = it })
            }
        }
        SectionLabel("Copia de seguridad")
        Card {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Guarda tus plantas, fotos e historial en un archivo para no perderlos si cambias de móvil. La clave de Claude no se incluye.", color = Secondary, style = MaterialTheme.typography.bodyMedium)
                BigButton("Guardar copia", { export.launch("cuidaplantas-${LocalDate.now()}.zip") })
                BigButton("Recuperar copia", { import.launch(arrayOf("application/zip", "application/octet-stream")) }, primary = false)
                status?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
            }
        }
    }
    confirmImport?.let { uri ->
        AlertDialog(
            onDismissRequest = { confirmImport = null },
            title = { Text("¿Recuperar esta copia?") },
            text = { Text("Se sustituirán las plantas y el historial que hay ahora en este móvil.") },
            confirmButton = { TextButton(onClick = { confirmImport = null; vm.importBackup(uri) { m -> status = m } }) { Text("Recuperar") } },
            dismissButton = { TextButton(onClick = { confirmImport = null }) { Text("Cancelar") } },
        )
    }
}
