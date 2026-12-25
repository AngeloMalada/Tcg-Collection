package com.sidedecked.app.ui

import android.app.Application
import androidx.navigation.NavHostController
import androidx.navigation.compose.ComposeNavigator
import androidx.navigation.compose.composable
import androidx.navigation.createGraph
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class TabNavigationTest {
    private val tabs = listOf("sets", "collection", "lists")
    private val controller = NavHostController(ApplicationProvider.getApplicationContext<Application>()).apply {
        navigatorProvider.addNavigator(ComposeNavigator())
        graph = createGraph(startDestination = "sets") { for (route in tabs + "set" + "list") composable(route) { } }
    }
    private val at get() = controller.currentDestination?.route

    private fun open(tab: String) {
        controller.openTab(tab, "sets", atTab = at in tabs)
        assertEquals(tab, at)
    }

    @Test
    fun everyTabOpensAtItsFirstScreen() {
        open("lists")
        controller.navigate("list")
        open("lists")
        controller.navigate("list")
        open("sets")
        open("lists")
        open("collection")
        open("sets")
        controller.navigate("set")
        open("sets")
        controller.navigate("set")
        open("collection")
        open("sets")
        controller.navigate("list") // from a link, or just made from a deck
        open("lists")
        open("sets")
        controller.navigate("list")
        open("sets")
        controller.popBackStack()
        assertEquals(null, at) // nothing is left behind
    }
}
