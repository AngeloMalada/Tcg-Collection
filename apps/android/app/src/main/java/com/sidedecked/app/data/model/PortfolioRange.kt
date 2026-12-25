package com.sidedecked.app.data.model

import com.sidedecked.app.data.remote.PortfolioDay
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.pow

private const val DAY_MS = 24 * 3600_000L

/** How far back to look at the value of the collection. The web app has the same in lib/portfolio.ts. */
enum class PortfolioRange(val label: String, val days: Int?, private val period: String) {
    WEEK("7D", 7, "in the last 7 days"),
    MONTH("1M", 30, "in the last 30 days"),
    QUARTER("3M", 91, "in the last 3 months"),
    HALF_YEAR("6M", 182, "in the last 6 months"),
    MAX("Max", null, "");

    /** Which time a change is about: all of the range, or as far back as values were recorded. */
    fun periodOf(history: List<PortfolioDay>): String {
        val (first, last) = history.first() to history.last()
        return if (days != null && timeOf(last.day) - timeOf(first.day) >= days * DAY_MS) period
        else "since ${dateText(first.day, "d MMM yyyy")}"
    }
}

private fun format(pattern: String) = SimpleDateFormat(pattern, Locale.UK).apply { timeZone = TimeZone.getTimeZone("UTC") }

fun timeOf(day: String): Long = format("yyyy-MM-dd").parse(day)!!.time

fun dateText(day: String, pattern: String): String = format(pattern).format(timeOf(day))

/** Round numbers around [values], three to five of them, for the axis of a chart. */
fun ticksFor(values: List<Double>): List<Double> {
    val (low, high) = values.min() to values.max()
    // A steady value gets a scale that does not blow up its cents.
    val span = maxOf(high - low, high * 0.02, 0.1)
    val rough = span / 3
    val power = 10.0.pow(floor(log10(rough)))
    val step = listOf(1, 2, 5, 10).map { it * power }.first { it >= rough }
    val start = floor(low / step).toLong()
    val end = max(ceil(high / step).toLong(), start + 1)
    return (start..end).map { it * step }
}
