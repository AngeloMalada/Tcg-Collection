package com.sidedecked.app.data.remote

import com.sidedecked.app.BuildConfig

private val atYgoprodeck = Regex("""https://images\.ygoprodeck\.com/images/cards(_small)?/(\d+)\.jpg""")

/** The server's copy of a card picture at YGOPRODeck, which asks not to be linked to; any other address as it is. */
fun ownPicture(url: String, server: String = BuildConfig.API_BASE_URL): String {
    val (small, id) = atYgoprodeck.matchEntire(url)?.destructured ?: return url
    return "${server.trimEnd('/')}/v1/pictures/${if (small.isEmpty()) "large/" else ""}$id.jpg"
}
