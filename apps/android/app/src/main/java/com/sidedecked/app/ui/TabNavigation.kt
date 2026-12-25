package com.sidedecked.app.ui

import androidx.navigation.NavController

/**
 * Goes to the first screen of the tab [route], also from a screen further on in it. Tabs keep how far
 * they were scrolled, but screens further on are left for good: [atTab] tells which one is open now.
 */
fun NavController.openTab(route: String, start: String, atTab: Boolean) {
    if (route == currentDestination?.route) return
    if (popBackStack(route, inclusive = false, saveState = atTab)) return
    navigate(route) {
        popUpTo(start) { saveState = atTab }
        launchSingleTop = true
        restoreState = true
    }
}
